package com.meniviner.tankmalle;

import android.app.Presentation;
import android.content.Context;
import android.graphics.*;
import android.hardware.display.*;
import android.location.Location;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.*;
import android.widget.*;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import java.util.*;
import java.util.function.Consumer;
import org.maplibre.android.tile.TileOperation;
import org.maplibre.android.MapLibre;
import org.maplibre.android.annotations.*;
import org.maplibre.android.camera.CameraUpdateFactory;
import org.maplibre.android.geometry.*;
import org.maplibre.android.maps.*;

/** Owns one map display for the lifetime of the host surface. No phone window is launched. */
final class FuelMapSurface implements SurfaceCallback {
    private static final String STYLE = """
        {"version":8,"sources":{"planet":{"type":"vector","url":"https://tiles.openfreemap.org/planet"}},
        "layers":[
        {"id":"land","type":"background","paint":{"background-color":"#1e1e1e"}},
        {"id":"water","type":"fill","source":"planet","source-layer":"water","paint":{"fill-color":"#12364b"}},
        {"id":"roads","type":"line","source":"planet","source-layer":"transportation",
        "paint":{"line-color":"#69665e","line-width":{"stops":[[8,0.6],[16,5]]}}},
        {"id":"major","type":"line","source":"planet","source-layer":"transportation",
        "filter":["in","class","motorway","trunk","primary"],
        "paint":{"line-color":"#ba9130","line-width":{"stops":[[8,1],[16,7]]}}}]}
        """;
    static String pinLabel(CarStations.Station station, int ordinal) {
        Double price=station.lastPricePerLiter();
        return price==null ? Integer.toString(ordinal) : CarMoney.price(price)+"*";
    }
    private final Context context;
    private final Consumer<CarStations.Station> select;
    private final Runnable failure;
    private final Runnable firstFrame;
    static final long SURFACE_MS = 2_000, FRAME_MS = 8_000;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile Attempt attempt;
    private final Set<Surface> retired = Collections.newSetFromMap(new WeakHashMap<>());
    private List<CarStations.Station> stations = Collections.emptyList();
    private LatLng here;
    private final Rect stable = new Rect();
    private Surface activeSurface;
    private VirtualDisplay display;
    private Presentation window;
    private MapView view;
    private MapLibreMap map;
    private TextView attribution;
    private int width,height,density;
    private boolean closed;
    // A callback belongs to exactly one display, including after a same-Surface resize.
    // The main Handler is independent of the MapView, which may never attach.
    final class Attempt {
        private boolean tileParsed, frameReported, styleReady;
        int consecutiveTileErrors;
        private final Runnable timeout;
        private MapView.OnDidFailLoadingMapListener loadListener;
        private MapView.OnTileActionListener tileListener;
        private MapView.OnDidFinishRenderingFrameListener frameListener;

        Attempt(boolean waiting) {
            timeout = () -> fail(waiting ? "surface_timeout" : "frame_timeout");
        }
        void post(Runnable callback) {
            if (attempt != this) return;
            main.postAtTime(() -> {
                if (attempt != this) return;
                try { callback.run(); }
                catch (RuntimeException | LinkageError unsupported) { fail("map_callback_error"); }
            }, this, SystemClock.uptimeMillis());
        }
        void attach(MapView current) {
            loadListener = ignored -> post(() -> fail("map_style_failure"));
            tileListener = (op,x,y,z,wrap,overscaled,source) -> {
                if ("planet".equals(source) && (op == TileOperation.Error || op == TileOperation.EndParse))
                    post(() -> tile(op));
            };
            frameListener = (fullyRendered,encoding,rendering) -> {
                if (fullyRendered) post(this::frame);
            };
            current.addOnDidFailLoadingMapListener(loadListener);
            current.addOnTileActionListener(tileListener);
            current.addOnDidFinishRenderingFrameListener(frameListener);
        }
        void detach(MapView previous) {
            if (loadListener != null) cleanup(() -> previous.removeOnDidFailLoadingMapListener(loadListener));
            if (tileListener != null) cleanup(() -> previous.removeOnTileActionListener(tileListener));
            if (frameListener != null) cleanup(() -> previous.removeOnDidFinishRenderingFrameListener(frameListener));
        }
        void styleLoaded() {
            if (attempt != this) return;
            styleReady = true;
            CarQa.event(context,"map_style_ready");
        }
        void tile(TileOperation op) {
            if (attempt != this) return;
            if (op == TileOperation.Error) {
                CarQa.event(context,"map_tile_error");
                if (++consecutiveTileErrors >= 3) fail("map_tile_failure");
            } else if (op == TileOperation.EndParse) {
                consecutiveTileErrors = 0;
                if (!tileParsed) CarQa.event(context,"map_tile_parsed");
                tileParsed = true;
                if (map != null && !frameReported) map.triggerRepaint();
            }
        }
        void frame() {
            if (attempt != this || !styleReady || !tileParsed || frameReported) return;
            frameReported = true;
            main.removeCallbacks(timeout);
            CarQa.event(context,"map_first_complete_frame");
            firstFrame.run();
        }
        void fail(String label) {
            if (attempt != this) return;
            CarQa.event(context,label);
            close();
            failure.run();
        }
    }

    Attempt begin(boolean waiting) {
        release();
        if (closed) return null;
        var token = new Attempt(waiting);
        attempt = token;
        main.postAtTime(token.timeout,token,SystemClock.uptimeMillis() + (waiting ? SURFACE_MS : FRAME_MS));
        return token;
    }

    FuelMapSurface(Context context, Consumer<CarStations.Station> select, Runnable failure, Runnable firstFrame) {
        this.firstFrame=firstFrame;
        this.context=context;
        this.select=select;
        this.failure=failure;
        begin(true);
        CarQa.event(context,"map_waiting_for_surface");
    }
    void update(List<CarStations.Station> next, Location location) {
        if (closed) return;
        LatLng point=location==null ? null : new LatLng(location);
        boolean changed=!stations.equals(next);
        if(!changed && Objects.equals(here,point)) return;
        stations=new ArrayList<>(next);
        here=point;
        render(changed);
    }
    @Override public void onSurfaceAvailable(SurfaceContainer container) {
        Surface next = container.getSurface();
        if (next != null && retired.contains(next)) return;
        if (closed) {
            if (next != null) releaseSurface(next);
            return;
        }
        if (activeSurface != null && activeSurface == next && next.isValid() && width == container.getWidth()
                && height == container.getHeight() && density == container.getDpi()) return;
        if (activeSurface == next) activeSurface = null; // keep the same Surface on resize
        Attempt token = begin(false);
        CarQa.event(context,"map_surface_available");
        activeSurface = next;
        density = container.getDpi();
        width = container.getWidth();
        height = container.getHeight();
        if (next == null || !next.isValid() || width <= 0 || height <= 0 || density <= 0) {
            token.fail("map_invalid_surface");
            return;
        }
        try {
            MapLibre.getInstance(context.getApplicationContext());
            display=context.getSystemService(DisplayManager.class).createVirtualDisplay("Fuel stations",width,height,
                    container.getDpi(),activeSurface,DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION);
            if(display==null) { token.fail("map_display_failure"); return; }
            CarQa.event(context,"map_virtual_display_created");
            window=new Presentation(context,display.getDisplay());
            Context themed=window.getContext();
            MapView current=new MapView(themed,MapLibreMapOptions.createFromAttributes(themed)
                    .textureMode(true).compassEnabled(false).logoEnabled(false).attributionEnabled(false));
            view=current;
            FrameLayout frame=new FrameLayout(themed);
            // Host rectangles and tile coordinates are physical pixels, even in RTL.
            frame.setLayoutDirection(context.getResources().getConfiguration().getLayoutDirection());
            frame.addView(current);
            attribution=new TextView(themed);
            attribution.setText(R.string.fuel_map_attribution);
            attribution.setTextColor(Color.WHITE);
            attribution.setBackgroundColor(0xcc121212);
            attribution.setTextSize(11);
            attribution.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
            frame.addView(attribution,new FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM|Gravity.START));
            window.setContentView(frame);
            window.show();
            token.attach(current);
            current.onCreate(null);
            current.onStart();
            current.onResume();
            current.getMapAsync(ready -> token.post(() -> {
                CarQa.event(context,"map_style_requested");
                ready.setStyle(new Style.Builder().fromJson(STYLE), style -> token.post(() -> {
                    map = ready;
                    render(true);
                    token.styleLoaded();
                    ready.triggerRepaint();
                }));
            }));
        } catch(RuntimeException | LinkageError unsupported) { token.fail("map_setup_failure"); }
    }
    private Bitmap pin(String label, boolean position) {
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(26);
        p.setTypeface(Typeface.DEFAULT_BOLD);
        int w=position ? 28 : Math.max(48,Math.round(p.measureText(label))+24);
        Bitmap b=Bitmap.createBitmap(w,position ? 28 : 48,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(b);
        if(position){
            p.setColor(Color.WHITE); c.drawCircle(14,14,14,p);
            p.setColor(0xff1976d2); c.drawCircle(14,14,10,p);
        } else {
            p.setColor(CarBitmapIconFactory.GOLD);
            c.drawRoundRect(0,0,w,48,16,16,p);
            p.setColor(0xff121212); p.setTextAlign(Paint.Align.CENTER);
            c.drawText(label,w/2f,33,p);
        }
        return b;
    }
    void recenter() {
        if (attempt != null) attempt.consecutiveTileErrors = 0;
        render(true);
    }
    private void render(boolean fit) {
        if(map==null || width<=0 || height<=0) return;
        Rect area=new Rect(stable);
        if(!area.intersect(0,0,width,height)) area.set(0,0,width,height);
        int right=width-area.right,bottom=height-area.bottom;
        boolean rtl=context.getResources().getConfiguration().getLayoutDirection()==View.LAYOUT_DIRECTION_RTL;
        attribution.setTranslationX(rtl ? -right : area.left);
        attribution.setTranslationY(-bottom);
        attribution.setMaxWidth(area.width());
        map.clear();
        var factory=IconFactory.getInstance(context);
        List<LatLng> points=new ArrayList<>();
        if(here!=null) {
            points.add(here);
            map.addMarker(new MarkerOptions().position(here).icon(factory.fromBitmap(pin("",true))));
        }
        for(int i=0;i<stations.size();i++){
            var s=stations.get(i);
            var point=new LatLng(s.lat(),s.lon());
            points.add(point);
            String text=pinLabel(s,i+1);
            map.addMarker(new MarkerOptions().position(point).snippet(s.lastPriceDate()).icon(factory.fromBitmap(pin(text,false))));
        }
        if(!fit || points.isEmpty()) return;
        if(points.size()==1 || new HashSet<>(points).size()==1) {
            map.setPadding(area.left,area.top,right,bottom);
            map.moveCamera(CameraUpdateFactory.newLatLngZoom(points.get(0),15));
        } else {
            // Bounds fitting replaces persistent padding. Supply the physical host insets once.
            map.setPadding(0,0,0,0);
            int margin=Math.min(64,Math.min(area.width(),area.height())/5);
            map.moveCamera(CameraUpdateFactory.newLatLngBounds(new LatLngBounds.Builder().includes(points).build(),
                    area.left+margin,area.top+margin,right+margin,bottom+margin));
        }
    }
    @Override public void onStableAreaChanged(Rect area) { stable.set(area); render(true); }
    @Override public void onScroll(float x,float y) { if(map!=null) map.scrollBy(-x,-y); }
    @Override public void onFling(float x,float y) { if(map!=null) map.scrollBy(x*0.18f,y*0.18f,360); }
    @Override public void onScale(float x,float y,float scale) {
        if(map!=null && scale>0 && Float.isFinite(scale)) map.setZoom(map.getZoom()+Math.log(scale)/Math.log(2),
                x<0 || y<0 ? new PointF(width/2f,height/2f) : new PointF(x,y),0);
    }
    @Override public void onClick(float x,float y) {
        if(map==null || (!stable.isEmpty() && !stable.contains((int)x,(int)y))) return;
        CarStations.Station selected=null;
        double distance=54;
        for(var s:stations){
            PointF p=map.getProjection().toScreenLocation(new LatLng(s.lat(),s.lon()));
            double d=Math.hypot(p.x-x,p.y-y-24);
            if(d<distance) { selected=s; distance=d; }
        }
        if(selected!=null) select.accept(selected);
    }
    @Override public void onSurfaceDestroyed(SurfaceContainer container) {
        Surface old = container.getSurface();
        if (closed || old == null || old != activeSurface) return;
        // The host can destroy an old size after handing us the resized surface.
        if (old.isValid() && container.getWidth() > 0 && container.getHeight() > 0
                && (container.getWidth() != width || container.getHeight() != height)) return;
        CarQa.event(context,"map_surface_destroyed");
        begin(true); // A replacement is not guaranteed to arrive.
    }
    void close() {
        if (closed) return;
        closed = true;
        release();
        stations = Collections.emptyList();
        here = null;
    }
    private void cleanup(Runnable action) {
        try { action.run(); }
        catch (RuntimeException | LinkageError ignored) { CarQa.event(context,"map_cleanup_failure"); }
    }
    private void releaseSurface(Surface surface) {
        retired.add(surface);
        cleanup(surface::release);
        CarQa.event(context,"map_surface_released");
    }
    private void release() {
        Attempt previousToken = attempt;
        attempt = null;
        if (previousToken != null) main.removeCallbacksAndMessages(previousToken);
        MapView previous = view;
        Presentation oldWindow = window;
        VirtualDisplay oldDisplay = display;
        Surface oldSurface = activeSurface;
        view = null; map = null; window = null; display = null; activeSurface = null; attribution = null;
        if (previous != null) {
            if (previousToken != null) previousToken.detach(previous);
            cleanup(previous::onPause);
            cleanup(previous::onStop);
            cleanup(previous::onDestroy);
        }
        if (oldWindow != null) cleanup(oldWindow::dismiss);
        if (oldDisplay != null) {
            cleanup(oldDisplay::release);
            CarQa.event(context,"map_virtual_display_released");
        }
        if (oldSurface != null) releaseSurface(oldSurface);
        if (previousToken != null) CarQa.event(context,"map_teardown");
    }
}
