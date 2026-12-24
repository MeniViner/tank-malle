package com.meniviner.tankmalle;

import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.media.ImageReader;
import android.os.*;
import androidx.car.app.*;
import androidx.car.app.model.*;
import androidx.car.app.navigation.model.MapWithContentTemplate;
import androidx.car.app.serialization.Bundleable;
import androidx.car.app.testing.TestCarContext;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;
import static org.junit.Assert.*;

@androidx.annotation.OptIn(markerClass=androidx.car.app.annotations.ExperimentalCarApi.class)
public class CarProjectionTest {
    private final android.app.Instrumentation runner=InstrumentationRegistry.getInstrumentation();
    private Template roundTrip(Template template) throws Exception {
        Parcel p=Parcel.obtain();
        try {
            Bundleable.create(template).writeToParcel(p,0);
            p.setDataPosition(0);
            return (Template)Bundleable.CREATOR.createFromParcel(p).get();
        } finally { p.recycle(); }
    }
    private List<?> load(Section<?> section) {
        var delegate=section.getItemsDelegate();
        List<Object> rows=new ArrayList<>();
        assertTrue(delegate.getSize()>0);
        delegate.requestItemRange(0,delegate.getSize()-1,new OnDoneCallback(){
            @Override public void onSuccess(Bundleable response) {
                try { rows.addAll((List<?>)response.get()); }
                catch(Exception e) { throw new AssertionError(e); }
            }
        });
        assertEquals(delegate.getSize(),rows.size());
        return rows;
    }
    @Test public void projectedHosts() {
        runner.runOnMainSync(() -> {
            try {
                var app=runner.getTargetContext();
                var prefs=CarDashboardPlugin.state(app);
                var previous=prefs.getString("dashboard",null);
                var scope=prefs.getString("scope",null);
                try {
                    prefs.edit().putString("scope","test/car").putString("dashboard","""
                            {"scope":"test/car","name":"Sample","split":[300,100,50],
                             "briefs":{"ownership":{"value":"450 ₪"}},"stations":[{"name":"פז","lat":32.1,"lng":34.8,"paid":"7.25 ₪"}]}
                            """).commit();
                    for(int api=6;api<=9;api++){
                        var context=TestCarContext.createCarContext(app);
                        context.updateHandshakeInfo(new HandshakeInfo("test.host",api));
                        var root=new StationCarScreen(context,StationCarScreen.Page.HOME);
                        for(String id:List.of("HOME","STATIONS","FUEL","QUICK")){
                            var tabs=(TabTemplate)root.onGetTemplate();
                            tabs.getTabCallbackDelegate().sendTabSelected(id,new OnDoneCallback(){});
                            var restored=(TabTemplate)roundTrip(root.onGetTemplate());
                            assertEquals(4,restored.getTabs().size());
                            assertEquals(id,restored.getActiveTabContentId());
                            Template content=restored.getTabContents().getTemplate();
                            assertTrue(api>=8 ? content instanceof SectionedItemTemplate : content instanceof ListTemplate);
                            if(content instanceof SectionedItemTemplate modern){
                                for(var section:modern.getSections()) load(section);
                                if(id.equals("HOME")) {
                                    assertEquals(1,modern.getSections().size());
                                    assertEquals(3,load(modern.getSections().get(0)).size());
                                }
                                if(id.equals("STATIONS") && api==9) {
                                    assertTrue(modern.getSections().get(0) instanceof ChipSection);
                                    assertEquals(3,load(modern.getSections().get(0)).size());
                                }
                                if(id.equals("FUEL")) {
                                    var first=(Row)load(modern.getSections().get(0)).get(0);
                                    assertEquals("טווח נסיעה",first.getTitle().toString());
                                }
                                if(id.equals("QUICK")) {
                                    assertEquals(1,modern.getSections().size());
                                    var only=(Row)load(modern.getSections().get(0)).get(0);
                                    assertEquals("אין תחנה מזוהה",only.getTitle().toString());
                                    assertNull(only.getOnClickDelegate());
                                }
                            }
                        }
                        var screen=new StationCarScreen(context,StationCarScreen.Page.MAP);
                        Template result=roundTrip(screen.onGetTemplate());
                        if(api>=7){
                            Template list=((MapWithContentTemplate)result).getContentTemplate();
                            if(api==7) assertTrue(list instanceof ListTemplate);
                            else assertEquals(api==9,((SectionedItemTemplate)list).getSearchHeader()!=null);
                        } else assertTrue(result instanceof MessageTemplate);
                        screen.onStop(screen);
                    }
                } finally { prefs.edit().putString("scope",scope).putString("dashboard",previous).commit(); }
            } catch(Exception e){ throw new AssertionError(e); }
        });
    }
    @Test public void virtualDisplayDrawsPricePin() throws Exception { verifyDrawing(false); }
    @Test public void lateDestroyDoesNotStopReplacementDisplay() throws Exception { verifyDrawing(true); }

    private void verifyDrawing(boolean replace) throws Exception {
        CountDownLatch painted=new CountDownLatch(1);
        CountDownLatch firstFrame=new CountDownLatch(1);
        AtomicBoolean failed=new AtomicBoolean();
        AtomicBoolean selected=new AtomicBoolean();
        var surface=new FuelMapSurface(runner.getTargetContext(),s->selected.set("1".equals(s.id())),()->failed.set(true),firstFrame::countDown);
        try(ImageReader first=ImageReader.newInstance(800,480,PixelFormat.RGBA_8888,3);
            ImageReader images=ImageReader.newInstance(800,480,PixelFormat.RGBA_8888,3)){
            AtomicBoolean acceptingFrames=new AtomicBoolean(true);
            images.setOnImageAvailableListener(reader -> {
                if(!acceptingFrames.get()) return;
                try(var frame=reader.acquireLatestImage()){
                    if(frame==null) return;
                    var plane=frame.getPlanes()[0];
                    var buffer=plane.getBuffer();
                    long count=0,sumX=0,sumY=0;
                    for(int y=0;y<480;y+=2) for(int x=0;x<800;x+=2){
                        int i=y*plane.getRowStride()+x*plane.getPixelStride();
                        if((buffer.get(i)&255)>235 && (buffer.get(i+1)&255)>180 && (buffer.get(i+2)&255)<55) { count++; sumX+=x; sumY+=y; }
                    }
                    if(count>50 && Math.abs(sumX/count-260)<25 && Math.abs(sumY/count-240)<40)
                        painted.countDown();
                }
            },new Handler(Looper.getMainLooper()));
            try {
                runner.runOnMainSync(()->{
                    surface.update(List.of(new CarStations.Station("1","Test",32.09,34.8,"",true,"","",7.25,"7 בדצמ׳")),null);
                    var old=new SurfaceContainer(first.getSurface(),800,480,160);
                    if(replace) surface.onSurfaceAvailable(old);
                    surface.onSurfaceAvailable(new SurfaceContainer(images.getSurface(),800,480,160));
                    if(replace) surface.onSurfaceDestroyed(old);
                    surface.onStableAreaChanged(new Rect(0,0,520,480));
                });
                assertTrue(painted.await(20,TimeUnit.SECONDS));
                assertTrue("No fully rendered vector frame",firstFrame.await(16,TimeUnit.SECONDS));
                assertFalse(failed.get());
                runner.runOnMainSync(()->{ surface.onClick(260,216); surface.onScroll(10,20); surface.onScale(250,240,1.2f); surface.onFling(100,30); });
                assertTrue("Station tap",selected.get());
            } finally {
                // Serialize teardown with pixel reads and invalidate callbacks already queued.
                runner.runOnMainSync(() -> {
                    acceptingFrames.set(false);
                    images.setOnImageAvailableListener(null,null);
                    surface.close();
                });
            }
        }
    }

    @Test public void densePinsFitHebrewStableArea() throws Exception {
        verifyCluster(new Locale("iw","IL"),new Rect(0,0,520,480),android.view.View.LAYOUT_DIRECTION_RTL);
    }

    @Test public void densePinsFitEnglishStableArea() throws Exception {
        verifyCluster(Locale.US,new Rect(280,0,800,480),android.view.View.LAYOUT_DIRECTION_LTR);
    }

    private void verifyCluster(Locale locale,Rect area,int direction) throws Exception {
        var base=runner.getTargetContext();
        var config=new android.content.res.Configuration(base.getResources().getConfiguration());
        config.setLocale(locale);
        var localized=base.createConfigurationContext(config);
        assertEquals(direction,localized.getResources().getConfiguration().getLayoutDirection());
        var pins=new ArrayList<CarStations.Station>();
        for(int i=0;i<4;i++) {
            // Roughly 200 m apart. Four labelled corners force the bounds camera path.
            pins.add(new CarStations.Station("s"+i,"Station "+i,32.09+(i/2)*.0018,34.8+(i%2)*.0022,
                    "",true,"","",7.25+i*.01,"7 בדצמ׳"));
        }
        var complete=new CountDownLatch(1);
        var failed=new AtomicBoolean();
        var ready=new AtomicBoolean();
        var running=new AtomicBoolean(true);
        var diagnostic=new java.util.concurrent.atomic.AtomicReference<>("No rendered frame");
        var surface=new FuelMapSurface(localized,s->{},()->{failed.set(true);complete.countDown();},()->ready.set(true));
        try(var images=ImageReader.newInstance(800,480,PixelFormat.RGBA_8888,3)) {
            images.setOnImageAvailableListener(reader->{
                if(!running.get()) return;
                try(var image=reader.acquireLatestImage()) {
                    if(image==null || !ready.get()) return;
                    var plane=image.getPlanes()[0];
                    var buffer=plane.getBuffer();
                    int[] pixels=new int[4];
                    int outside=0;
                    Rect bounds=new Rect();
                    int stride=plane.getRowStride(),step=plane.getPixelStride();
                    for(int y=0;y<480;y++) for(int x=0;x<800;x++) {
                        int i=y*stride+x*step;
                        if((buffer.get(i)&255)<=235 || (buffer.get(i+1)&255)<=180 || (buffer.get(i+2)&255)>=55) continue;
                        bounds.union(x,y,x+1,y+1);
                        if(!area.contains(x,y)) outside++;
                        pixels[(y>=area.centerY()?2:0)+(x>=area.centerX()?1:0)]++;
                    }
                    diagnostic.set(locale+" stable="+area+" pins="+bounds+" outside="+outside+" counts="+Arrays.toString(pixels));
                    // Require the full pin silhouettes in all four quadrants, away from the clip edges.
                    // At 160 dpi a price marker has about 580 solid gold pixels after text and scaling.
                    int min=Arrays.stream(pixels).min().orElse(0);
                    int max=Arrays.stream(pixels).max().orElse(0);
                    if(min>400 && min>max*0.8) {
                        if(outside>0 || bounds.left<=area.left || bounds.top<=area.top
                                || bounds.right>=area.right || bounds.bottom>=area.bottom) failed.set(true);
                        complete.countDown();
                    }
                }
            },new Handler(Looper.getMainLooper()));
            try {
                runner.runOnMainSync(()->{
                    surface.update(pins,null);
                    surface.onSurfaceAvailable(new SurfaceContainer(images.getSurface(),800,480,160));
                    surface.onStableAreaChanged(area);
                });
                boolean captured=complete.await(20,TimeUnit.SECONDS);
                assertTrue(diagnostic.get(),captured && !failed.get());
            } finally {
                runner.runOnMainSync(()->{
                    running.set(false);
                    images.setOnImageAvailableListener(null,null);
                    surface.close();
                });
            }
        }
    }
}
