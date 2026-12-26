package com.meniviner.tankmalle;

import android.content.SharedPreferences;
import android.os.*;
import androidx.annotation.NonNull;
import androidx.car.app.*;
import androidx.car.app.constraints.ConstraintManager;
import androidx.car.app.model.*;
import androidx.lifecycle.*;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.JSONObject;

/** All readings are optional. A navigation path to POIs survives any sensor or cache failure. */
final class CarRangeScreen extends Screen implements DefaultLifecycleObserver {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final CarReadings readings = new CarReadings();
    private final SharedPreferences prefs;
    private boolean visible;
    private final SharedPreferences.OnSharedPreferenceChangeListener changed = (p, key) -> {
        if ("scope".equals(key) || "dashboard".equals(key)) handler.post(() -> {
            if (!visible) return;
            if ("scope".equals(key)) getScreenManager().popToRoot();
            else invalidate();
        });
    };
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!visible) return;
            invalidate();
            handler.postDelayed(this, 15_000);
        }
    };
    static void open(CarContext c) {
        if (CarProfile.rangeEnabled()) c.getCarService(ScreenManager.class).push(new CarRangeScreen(c));
    }
    CarRangeScreen(CarContext c) {
        super(c);
        prefs = CarDashboardPlugin.state(c);
        getLifecycle().addObserver(this);
    }
    @Override public void onStart(@NonNull LifecycleOwner owner) {
        visible = true;
        if (!CarSnapshot.fictional()) {
            prefs.registerOnSharedPreferenceChangeListener(changed);
            readings.start(getCarContext(), this::invalidate);
            handler.postDelayed(tick,15_000);
        }
    }
    @Override public void onStop(@NonNull LifecycleOwner owner) {
        visible = false;
        prefs.unregisterOnSharedPreferenceChangeListener(changed);
        handler.removeCallbacksAndMessages(null);
        readings.stop();
    }
    record Estimate(double percent, double km, long at, boolean partial) {}
    static Estimate estimate(JSONObject r, long now, TripStore.Today captured) {
        if (r == null) return null;
        long at = r.optLong("asOf");
        if (at <= 0 || at > now || now-at >= 86_400_000) return null;
        double liters = r.optDouble("liters"), capacity = r.optDouble("capacity");
        double rate = r.optDouble("rate"), reserve = r.optDouble("reserve");
        if (!(capacity > 0 && liters >= 0 && liters <= capacity && rate > 0 && reserve >= 0 && reserve < capacity)
                || !Double.isFinite(capacity + rate)) return null;
        double km = Math.max(0,(liters-reserve)/rate);
        boolean partial = r.optBoolean("partialGps");
        long start = r.optLong("dayStart"), end = r.optLong("dayEnd");
        if (captured != null && end > start && now >= start && now < end && now-at <= 8*3_600_000
                && Double.isFinite(r.optDouble("rawLiters")) && captured.km()+.000001 >= r.optDouble("todayGps",0)) {
            var live = CarRange.project(r.optDouble("rawLiters"),capacity,rate,reserve,r.optDouble("dailyKm"),
                r.optDouble("dayKm"),r.optDouble("coverage",0),captured.km(),captured.incomplete(),
                r.optLong("from"),start,end,now);
            if (live == null) return null;
            liters = live.liters();
            km = live.kmToReserve();
            partial |= captured.incomplete();
        }
        return Double.isFinite(km) ? new Estimate(100*liters/capacity,km,at,partial) : null;
    }

    private static String isolate(String s) { return "\u2066"+s+"\u2069"; }
    private static String stamp(long at) {
        return isolate(new SimpleDateFormat("dd/MM HH:mm",Locale.ROOT).format(new Date(at)));
    }
    static List<Row> rows(boolean he, boolean ev, CarReadings readings, Estimate estimate, long now, long elapsed) {
        List<Row> rows = new ArrayList<>();
        String absent = he ? "לא זמין" : "Unavailable";
        String car = he ? "לפי הרכב" : "Vehicle";
        String model = he ? "אומדן מהיומן" : "Journal estimate";
        String km = he ? " ק״מ" : " km";
        var fuel = readings.fuel;
        var range = readings.rangeMeters;
        if (!ev) {
            String body = absent;
            if (fuel != null && fuel.fresh(elapsed))
                body = isolate(Math.round(fuel.value())+"%")+" · "+car+" · "+stamp(now-(elapsed-fuel.time()));
            else if (estimate != null)
                body = isolate(Math.round(estimate.percent())+"%")+" · "+model+" · "+stamp(estimate.at());
            rows.add(new Row.Builder().setTitle(he ? "דלק במכל" : "Tank level").addText(body).build());
        }
        String vehicle = range != null && range.fresh(elapsed)
            ? isolate(Math.round(range.value()/1000f)+km)+" · "+stamp(now-(elapsed-range.time())) : absent;
        rows.add(new Row.Builder().setTitle(he ? "טווח לפי הרכב" : "Vehicle-reported range").addText(vehicle).build());
        if (!ev) {
            String body = estimate == null ? absent : isolate(Math.round(estimate.km())+km)+" · "+model+" · "+
                stamp(estimate.at())+(estimate.partial() ? (he ? " · GPS חלקי" : " · Partial GPS") : "");
            rows.add(new Row.Builder().setTitle(he ? "מרחק משוער עד הרזרבה" : "Estimated distance to reserve").addText(body).build());
        }
        return rows;
    }
    @NonNull @Override public Template onGetTemplate() {
        boolean demo = CarSnapshot.fictional();
        JSONObject data = CarDashboardPlugin.dashboard(getCarContext());
        boolean ev = data.optBoolean("electric");
        long now = System.currentTimeMillis();
        JSONObject r = data.optJSONObject("range");
        TripStore.Today captured = null;
        if (!demo && !ev && r != null && now < r.optLong("dayEnd") && now >= r.optLong("dayStart")
                && r.optLong("gpsFrom") > 0 && now-r.optLong("asOf") <= 8*3_600_000) {
            try (TripStore db = new TripStore(getCarContext())) {
                captured = db.today(data.optString("scope"),r.optLong("gpsFrom"),r.optLong("dayStart"),now);
            } catch (RuntimeException unavailable) { /* Keep the last dated estimate. */ }
        }
        boolean he = getCarContext().getResources().getConfiguration().getLayoutDirection() == android.view.View.LAYOUT_DIRECTION_RTL;
        int limit = 6;
        if (getCarContext().getCarAppApiLevel() >= 2) try {
            limit = getCarContext().getCarService(ConstraintManager.class).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        } catch (RuntimeException ignored) {}
        var list = new ItemList.Builder();
        list.addItem(new Row.Builder().setTitle(he ? "תחנות" : "Stations")
            .setOnClickListener(() -> getScreenManager().popToRoot()).build());
        for (Row row : rows(he,ev,readings,estimate(r,now,captured),now,SystemClock.elapsedRealtime())) {
            if (--limit < 1) break;
            list.addItem(row);
        }
        return new ListTemplate.Builder().setTitle((he ? "דלק וטווח" : "Fuel & Range")+
            (demo ? (he ? " · דוגמה" : " · Demo") : "")).setHeaderAction(Action.BACK).setSingleList(list.build()).build();
    }
}
