package com.meniviner.tankmalle;

import android.content.Context;
import android.location.Location;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Shared only by screens on one projected host. No queries or selections on disk. */
final class StationSession {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static volatile List<CarStations.Station> lastGood = Collections.emptyList(); // public rows only
    List<CarStations.Station> catalog = lastGood;
    List<CarStations.Station> history = Collections.emptyList();
    String query = "", selection;
    private String scope;
    private int epoch;
    private long binding;
    CarStations.Filter filter = CarStations.Filter.ALL;
    boolean loading, failed;
    Location fix;
    private Location order;
    Runnable refresh;

    void load(Context context) {
        if (loading) return;
        loading = true;
        failed = false;
        IO.execute(() -> {
            CarStations.Catalog read;
            try { read = CarStations.catalog(context); }
            catch (Exception unavailable) { read = new CarStations.Catalog(Collections.emptyList(),true); }
            CarStations.Catalog result = read;
            new Handler(Looper.getMainLooper()).post(() -> {
                loaded(result);
                if (refresh != null) refresh.run();
            });
        });
    }

    void loaded(CarStations.Catalog result) {
        loading = false;
        failed = result.partial();
        if (!failed) lastGood = catalog = result.stations();
        else if (catalog.isEmpty()) catalog = result.stations();
    }

    boolean sync(JSONObject data, long nextBinding) {
        String next = data.optString("scope","");
        boolean changed = scope != null && (!scope.equals(next) || binding != nextBinding);
        binding = nextBinding;
        if (changed) {
            epoch++;
            query = "";
            selection = null;
            filter = CarStations.Filter.ALL;
            order = fix = null;
        }
        scope = next;
        var visits = CarStations.history(data.optJSONArray("stations"));
        if (!changed && history.equals(visits)) return false;
        history = visits;
        return true;
    }

    int epoch() { return epoch; }
    boolean located(boolean permission) {
        if (!permission || fix == null || !fix.hasAccuracy() || !(fix.getAccuracy() >= 0 && fix.getAccuracy() <= 100)
                || !CarStations.coordinates(fix.getLatitude(),fix.getLongitude())) return false;
        long age = SystemClock.elapsedRealtimeNanos() - fix.getElapsedRealtimeNanos();
        return fix.getElapsedRealtimeNanos() > 0 && age >= 0 && age <= 120_000_000_000L;
    }

    void resetOrder() { order = null; }
    CarStations.Result results(boolean located, int maximum, boolean map) {
        if (!located) order = null;
        else if (order == null) order = fix;
        var result = CarStations.results(catalog,history,query,filter,
                order == null ? null : order.getLatitude(), order == null ? null : order.getLongitude(), maximum,map);
        if (located && order != fix) {
            // Changing row order consumes steps on older hosts. Update just the distance.
            result.rows().replaceAll(match -> new CarStations.Match(match.station(),
                    CarStations.metersFrom(fix.getLatitude(),fix.getLongitude(),match.station())));
        }
        return result;
    }
}
