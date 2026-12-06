package com.meniviner.tankmalle;

import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.net.Uri;
import android.os.*;
import androidx.annotation.NonNull;
import androidx.car.app.*;
import androidx.car.app.constraints.ConstraintManager;
import androidx.car.app.model.*;
import androidx.core.content.ContextCompat;
import androidx.lifecycle.*;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.*;

final class StationCarScreen extends Screen implements DefaultLifecycleObserver, LocationListener {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static volatile List<CarStations.Station> catalog;
    enum Page { HOME, STATIONS, MAP, PARKED }
    private final Page page;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final LocationManager gps;
    private Location fix;
    private boolean visible;
    private boolean loadingCatalog;
    private final Runnable tick = new Runnable() {
        @Override public void run() { if (visible) { invalidate(); handler.postDelayed(this,30_000); } }
    };
    private final SharedPreferences.OnSharedPreferenceChangeListener changes = (p,k) -> { if ("dashboard".equals(k) || "scope".equals(k)) handler.post(this::invalidate); };

    StationCarScreen(CarContext context, Page page) {
        super(context);
        this.page = page;
        prefs = CarDashboardPlugin.state(context);
        gps = (LocationManager)context.getSystemService(Context.LOCATION_SERVICE);
        getLifecycle().addObserver(this);
    }
    @Override public void onStart(@NonNull LifecycleOwner owner) {
        visible = true;
        if (page == Page.HOME) {
            CarDashboardPlugin.record(getCarContext(),"shown");
            CarEntryReminders.onEntry(getCarContext());
        } else if (page == Page.MAP) {
            CarDashboardPlugin.record(getCarContext(),"mapShown");
        }
        prefs.registerOnSharedPreferenceChangeListener(changes);
        handler.postDelayed(tick,30_000);
        if (catalog == null && !loadingCatalog) {
            loadingCatalog = true;
            IO.execute(() -> {
                try { catalog = CarStations.catalog(getCarContext()); } catch (Exception ignored) { }
                handler.post(() -> {
                    loadingCatalog = false;
                    if (visible) invalidate();
                });
            });
        }
        if (ContextCompat.checkSelfPermission(getCarContext(),Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            try {
                fix = gps.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                gps.requestLocationUpdates(LocationManager.GPS_PROVIDER,15_000,0,this,Looper.getMainLooper());
            } catch (SecurityException | IllegalArgumentException ignored) { fix = null; }
        }
    }
    @Override public void onStop(@NonNull LifecycleOwner owner) {
        visible = false;
        handler.removeCallbacks(tick);
        prefs.unregisterOnSharedPreferenceChangeListener(changes);
        gps.removeUpdates(this);
        fix = null;
    }
    @Override public void onLocationChanged(@NonNull Location value) { fix = value; invalidate(); }
    @Override public void onProviderDisabled(@NonNull String provider) { fix = null; invalidate(); }
    @Override public void onProviderEnabled(@NonNull String provider) {}
    @Override public void onStatusChanged(String provider,int status,Bundle extras) {}

    private boolean usableFix(long maxAgeMs, float maxAccuracy) {
        long age = fix == null ? Long.MAX_VALUE : SystemClock.elapsedRealtime() - fix.getElapsedRealtimeNanos()/1_000_000;
        return fix != null && age >= 0 && age <= maxAgeMs && fix.hasAccuracy() && fix.getAccuracy() <= maxAccuracy;
    }
    private List<CarStations.Match> nearby(JSONObject data, long maxAgeMs, float maxAccuracy) {
        boolean usable = usableFix(maxAgeMs, maxAccuracy);
        return CarStations.rank(catalog == null ? Collections.emptyList() : catalog, CarStations.history(data.optJSONArray("stations")),
                usable ? fix.getLatitude() : null, usable ? fix.getLongitude() : null);
    }
    private CarStations.Station stationAtPump(JSONObject data) {
        if (fix == null || catalog == null) return null;
        return CarStations.atPump(nearby(data, 60_000, 40));
    }
    private void markStop(JSONObject data, String kind, CarStations.Station suggested) {
        CarContext context = getCarContext();
        CarStations.Station current = stationAtPump(data);
        if (suggested != null && (current == null || !suggested.key().equals(current.key()))) {
            CarToast.makeText(context, "המיקום השתנה. אפשר לבחור רישום בעצירה.", CarToast.LENGTH_LONG).show();
            invalidate();
            return;
        }
        boolean saved = ParkedStops.mark(context, data.optString("scope"), kind, current, usableFix(60_000, 40) ? fix : null, System.currentTimeMillis());
        String text = saved ? "העצירה נשמרה. בחניה משלימים את הפרטים באפליקציה." : "יש לפתוח את האפליקציה בחניה ולבדוק את הטיוטות.";
        CarToast.makeText(context, text, CarToast.LENGTH_LONG).show();
    }
    private void navigate(CarStations.Station s) {
        Uri destination = Uri.parse("geo:" + s.lat() + "," + s.lon());
        try { getCarContext().startCarApp(new Intent(CarContext.ACTION_NAVIGATE, destination));
            CarDashboardPlugin.record(getCarContext(),"navigated"); }
        catch (RuntimeException unavailable) { CarToast.makeText(getCarContext(),"אין יישום ניווט זמין",CarToast.LENGTH_SHORT).show(); }
    }
    private String range(JSONObject data, long now) {
        JSONObject r = data.optJSONObject("range");
        if (r == null || now < r.optLong("asOf") || now - r.optLong("asOf") > 86_400_000) return null;
        long start = r.optLong("dayStart"), end = r.optLong("dayEnd");
        if (!(r.optDouble("rate") > 0) || end <= start) return null;
        double liters = r.optDouble("liters"), km = Math.max(0,(liters-r.optDouble("reserve"))/r.optDouble("rate"));
        boolean partial = r.optBoolean("partialGps");
        boolean measured = r.optBoolean("hasGps", r.optDouble("todayGps", 0) > 0);
        String prefix = "עדכון אחרון · ";
        if (r.optDouble("capacity") > 0 && Double.isFinite(r.optDouble("rawLiters"))
                && now < end && now - r.optLong("asOf") <= 8*3_600_000) {
            try (TripStore store = new TripStore(getCarContext())) {
                TripStore.Today captured = store.today(data.optString("scope"),r.optLong("gpsFrom"),start,now);
                partial |= captured.incomplete();
                if (captured.km() + .000001 >= r.optDouble("todayGps",0)) {
                    CarRange.Projection live = CarRange.project(r.optDouble("rawLiters"),r.optDouble("capacity"),r.optDouble("rate"),r.optDouble("reserve"),
                        r.optDouble("dailyKm"),r.optDouble("dayKm"),r.optDouble("coverage",0),captured.km(),captured.incomplete(),
                        r.optLong("from"),start,end,now);
                    if (live == null) return null;
                    measured |= captured.km() > 0;
                    liters = live.liters(); km = live.kmToReserve(); prefix = "";
                }
            }
        }
        if (!Double.isFinite(liters) || !Double.isFinite(km)) return null;
        String source = partial ? "קליטת GPS חלקית" : measured ? "לפי מרחק והרגלי נסיעה" :
                r.has("hasGps") ? "לפי הרגלי נסיעה" : "לפי הצריכה שנלמדה";
        return prefix + "כ־" + Math.round(liters) + " ל׳ · כ־" + Math.round(km) + " ק״מ עד הרזרבה · " + source;
    }
    @NonNull @Override public Template onGetTemplate() {
        CarContext ctx = getCarContext();
        JSONObject data = CarDashboardPlugin.dashboard(ctx);
        if (page == Page.MAP) {
            boolean located = usableFix(120_000,100) && ContextCompat.checkSelfPermission(ctx,
                    Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            int mapLimit = ctx.getCarAppApiLevel() < 2 ? 6 :
                    ctx.getCarService(ConstraintManager.class).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_PLACE_LIST);
            List<CarStations.Match> candidates = located ? nearby(data,120_000,100) : Collections.emptyList();
            if (loadingCatalog && located && candidates.isEmpty()) {
                return new PlaceListMapTemplate.Builder().setTitle("תחנות על המפה").setHeaderAction(Action.BACK)
                        .setLoading(true).build();
            }
            return CarStationMap.build(candidates,mapLimit,located,this::navigate);
        }
        ItemList.Builder rows = new ItemList.Builder();
        int limit = ctx.getCarAppApiLevel() < 2 ? 6 :
                ctx.getCarService(ConstraintManager.class).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        if (page == Page.STATIONS) {
            List<CarStations.Match> near = nearby(data,120_000,100);
            rows.setNoItemsMessage("אין תחנות זמינות. בחניה אפשר לאשר מיקום מדויק בטלפון.");
            for (int i=0;i<Math.min(limit,near.size());i++) {
                CarStations.Match m = near.get(i);
                String detail = Double.isFinite(m.meters()) ? String.format(Locale.forLanguageTag("he-IL"), "%.1f ק״מ",m.meters()/1000) : "מההיסטוריה שלך";
                Row.Builder row = new Row.Builder().setTitle(m.station().name()).addText(detail + (m.station().paid().isEmpty() ? "" : " · " + m.station().paid()));
                rows.addItem(row.setOnClickListener(() -> navigate(m.station())).build());
            }
        } else if (page == Page.PARKED) {
            String[] labels = { "תדלוק חדש", "סימון הוצאה", "סימון תקלה" };
            String[] kinds = { "fillup", "expense", "issue" };
            for (int i=0;i<Math.min(limit,labels.length);i++) {
                String kind = kinds[i];
                Row.Builder row = new Row.Builder().setTitle(labels[i]);
                if (!kind.equals("fillup")) row.addText("שמירת השעה ומקום העצירה במכשיר, אם זמין");
                rows.addItem(row.setOnClickListener(ParkedOnlyOnClickListener.create(() -> markStop(data, kind, null))).build());
            }
            JSONObject last = data.optJSONObject("lastResult");
            long now = System.currentTimeMillis();
            if (last != null && limit > labels.length && now >= last.optLong("at") && now-last.optLong("at") <= 86_400_000)
                rows.addItem(new Row.Builder().setTitle("הצריכה בתדלוק האחרון").addText(last.optString("text")).build());
        } else {
            rows.addItem(new Row.Builder().setTitle("תחנות דלק וניווט").setOnClickListener(() ->
                    getScreenManager().push(new StationCarScreen(ctx,Page.STATIONS))).build());
            long now = System.currentTimeMillis();
            String range = range(data,now);
            int count = 1;
            CarStations.Station pump = data.optString("scope").isEmpty() ? null : stationAtPump(data);
            if (pump != null && count < limit) {
                rows.addItem(new Row.Builder().setTitle("סימון תדלוק · " + pump.name())
                        .setOnClickListener(ParkedOnlyOnClickListener.create(() -> markStop(data, "fillup", pump))).build());
                count++;
            }
            if (count < limit && !data.optString("scope").isEmpty()) {
                rows.addItem(new Row.Builder().setTitle("רישום בעצירה").setOnClickListener(ParkedOnlyOnClickListener.create(() ->
                        getScreenManager().push(new StationCarScreen(ctx,Page.PARKED)))).build());
                count++;
            }
            if (range != null && count < limit) { rows.addItem(new Row.Builder().setTitle("טווח דלק משוער").addText(range).build()); count++; }
            JSONArray reminders = CarEntryReminders.rows(data, now);
            if (reminders != null && count < limit) for (int i=0;i<Math.min(limit-count,reminders.length());i++) {
                JSONObject reminder = reminders.optJSONObject(i);
                if (reminder != null) rows.addItem(new Row.Builder().setTitle(reminder.optString("title")).addText(reminder.optString("body")).build());
            }
        }
        ListTemplate.Builder template = new ListTemplate.Builder().setTitle(page == Page.STATIONS ? "תחנות דלק" : page == Page.PARKED ? "רישום בעצירה" : data.optString("name","טנק מלא"))
                .setHeaderAction(page == Page.HOME ? Action.APP_ICON : Action.BACK).setSingleList(rows.build());
        if (page == Page.HOME || page == Page.STATIONS) {
            Action map = new Action.Builder().setTitle("על המפה").setOnClickListener(() ->
                    getScreenManager().push(new StationCarScreen(ctx, Page.MAP))).build();
            template.setActionStrip(new ActionStrip.Builder().addAction(map).build());
        }
        return template.build();
    }
}
