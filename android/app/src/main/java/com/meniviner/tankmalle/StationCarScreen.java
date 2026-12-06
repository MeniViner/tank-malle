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
    private final boolean showStations;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final LocationManager gps;
    private Location fix;
    private boolean visible;
    private final Runnable tick = new Runnable() {
        @Override public void run() { if (visible) { invalidate(); handler.postDelayed(this,30_000); } }
    };
    private final SharedPreferences.OnSharedPreferenceChangeListener changes = (p,k) -> { if ("dashboard".equals(k) || "scope".equals(k)) handler.post(this::invalidate); };

    StationCarScreen(CarContext context, boolean showStations) {
        super(context);
        this.showStations = showStations;
        prefs = CarDashboardPlugin.state(context);
        gps = (LocationManager)context.getSystemService(Context.LOCATION_SERVICE);
        getLifecycle().addObserver(this);
    }
    @Override public void onStart(@NonNull LifecycleOwner owner) {
        visible = true;
        if (!showStations) CarDashboardPlugin.record(getCarContext(),"shown");
        prefs.registerOnSharedPreferenceChangeListener(changes);
        handler.postDelayed(tick,30_000);
        if (!showStations) return;
        if (catalog == null) IO.execute(() -> {
            try { catalog = CarStations.catalog(getCarContext()); } catch (Exception ignored) { }
            handler.post(() -> { if (visible) invalidate(); });
        });
        if (ContextCompat.checkSelfPermission(getCarContext(),Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            try {
                fix = gps.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                gps.requestLocationUpdates(LocationManager.GPS_PROVIDER,15_000,50,this,Looper.getMainLooper());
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

    private List<CarStations.Match> nearby(JSONObject data) {
        long age = fix == null ? Long.MAX_VALUE : SystemClock.elapsedRealtime() - fix.getElapsedRealtimeNanos()/1_000_000;
        boolean usable = fix != null && age >= 0 && age <= 120_000 && fix.hasAccuracy() && fix.getAccuracy() <= 100;
        return CarStations.rank(catalog == null ? Collections.emptyList() : catalog, CarStations.history(data.optJSONArray("stations")),
                usable ? fix.getLatitude() : null, usable ? fix.getLongitude() : null);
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
        String prefix = "עדכון אחרון · ";
        if (r.optDouble("capacity") > 0 && Double.isFinite(r.optDouble("rawLiters"))
                && now < end && now - r.optLong("asOf") <= 8*3_600_000) {
            try (TripStore store = new TripStore(getCarContext())) {
                TripStore.Today captured = store.today(data.optString("scope"),r.optLong("gpsFrom"),start,now);
                if (captured.km() + .000001 >= r.optDouble("todayGps",0)) {
                    CarRange.Projection live = CarRange.project(r.optDouble("rawLiters"),r.optDouble("capacity"),r.optDouble("rate"),r.optDouble("reserve"),
                        r.optDouble("dailyKm"),r.optDouble("dayKm"),r.optDouble("coverage",0),captured.km(),captured.incomplete(),
                        r.optLong("from"),start,end,now);
                    if (live == null) return null;
                    liters = live.liters(); km = live.kmToReserve(); prefix = "";
                }
            }
        }
        return prefix + "כ־" + Math.round(liters) + " ל׳ · כ־" + Math.round(km) + " ק״מ עד הרזרבה";
    }
    @NonNull @Override public Template onGetTemplate() {
        CarContext ctx = getCarContext();
        JSONObject data = CarDashboardPlugin.dashboard(ctx);
        ItemList.Builder rows = new ItemList.Builder();
        int limit = ctx.getCarAppApiLevel() < 2 ? 6 :
                ctx.getCarService(ConstraintManager.class).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        if (showStations) {
            List<CarStations.Match> near = nearby(data);
            rows.setNoItemsMessage("אין תחנות זמינות. בחניה אפשר לאשר מיקום מדויק בטלפון.");
            for (int i=0;i<Math.min(limit,near.size());i++) {
                CarStations.Match m = near.get(i);
                String detail = Double.isFinite(m.meters()) ? String.format(Locale.forLanguageTag("he-IL"), "%.1f ק״מ",m.meters()/1000) : "מההיסטוריה שלך";
                Row.Builder row = new Row.Builder().setTitle(m.station().name()).addText(detail + (m.station().paid().isEmpty() ? "" : " · " + m.station().paid()));
                rows.addItem(row.setOnClickListener(() -> navigate(m.station())).build());
            }
        } else {
            rows.addItem(new Row.Builder().setTitle("תחנות דלק וניווט").setOnClickListener(() ->
                    getScreenManager().push(new StationCarScreen(ctx,true))).build());
            long now = System.currentTimeMillis();
            String range = range(data,now);
            int count = 1;
            if (range != null && count < limit) { rows.addItem(new Row.Builder().setTitle("טווח דלק משוער").addText(range).build()); count++; }
            String today = new java.text.SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date(now));
            JSONArray reminders = today.equals(data.optString("day")) ? data.optJSONArray("reminders") : null;
            if (reminders != null && count < limit) for (int i=0;i<Math.min(limit-count,reminders.length());i++) {
                JSONObject reminder = reminders.optJSONObject(i);
                if (reminder != null) rows.addItem(new Row.Builder().setTitle(reminder.optString("title")).addText(reminder.optString("body")).build());
            }
        }
        return new ListTemplate.Builder().setTitle(showStations ? "תחנות דלק" : data.optString("name","טנק מלא"))
                .setHeaderAction(showStations ? Action.BACK : Action.APP_ICON).setSingleList(rows.build()).build();
    }
}
