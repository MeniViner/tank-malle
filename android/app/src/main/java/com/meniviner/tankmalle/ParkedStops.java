package com.meniviner.tankmalle;

import android.content.Context;
import android.content.SharedPreferences;
import android.location.Location;
import java.util.UUID;
import org.json.*;

/** Bounded, timestamped drafts. A second click or closing a screen cannot make a purchase. */
final class ParkedStops {
    private static SharedPreferences storage(Context c) { return c.getSharedPreferences("parked-stops",0); }
    static synchronized void clearAccount(Context c) { storage(c).edit().clear().apply(); }
    private static boolean current(Context c, String scope) {
        return !scope.isEmpty() && scope.equals(CarDashboardPlugin.state(c).getString("scope",""));
    }
    private static boolean validKind(String kind) {
        return "fillup".equals(kind) || "expense".equals(kind) || "issue".equals(kind);
    }
    static synchronized JSONArray list(Context c, String scope) throws JSONException {
        if (!current(c,scope)) return new JSONArray();
        JSONArray stored = new JSONArray(storage(c).getString(scope,"[]")), rows = new JSONArray();
        for (int i=0;i<stored.length();i++) {
            JSONObject row = stored.optJSONObject(i);
            if (row == null || !validKind(row.optString("kind")) || row.optLong("at") <= 0) continue;
            String id = row.optString("id");
            try {
                if (UUID.fromString(id).toString().equalsIgnoreCase(id)) rows.put(row);
            } catch (IllegalArgumentException ignored) { }
        }
        return rows;
    }
    static synchronized boolean mark(Context c, String scope, String kind, CarStations.Station station, Location fix, long now) {
        if (!current(c,scope) || !validKind(kind) || now <= 0) return false;
        try {
            JSONArray rows = list(c,scope);
            JSONObject last = rows.optJSONObject(rows.length()-1);
            JSONObject previousStation = last == null ? null : last.optJSONObject("station");
            boolean sameStation = station == null ? previousStation == null : previousStation != null
                    && (station.id().isEmpty() ? station.name().equals(previousStation.optString("name"))
                            && station.lat() == previousStation.optDouble("lat") && station.lon() == previousStation.optDouble("lng")
                            : station.id().equals(previousStation.optString("stationId")));
            if (sameStation && last != null && kind.equals(last.optString("kind"))
                    && now-last.optLong("at") >= 0 && now-last.optLong("at") < 10_000) return true;
            if (rows.length() >= 64) return false;
            JSONObject row = new JSONObject().put("id",UUID.randomUUID().toString()).put("at",now).put("kind",kind);
            if (station != null) row.put("station",new JSONObject().put("name",station.name()).put("stationId",station.id())
                    .put("lat",station.lat()).put("lng",station.lon()));
            if (station == null && !kind.equals("fillup") && fix != null) {
                row.put("point", new JSONObject().put("lat", Math.round(fix.getLatitude() * 10000) / 10000.0)
                        .put("lng", Math.round(fix.getLongitude() * 10000) / 10000.0));
            }
            rows.put(row);
            boolean saved=storage(c).edit().putString(scope,rows.toString()).commit();
            if(saved && "fillup".equals(kind)) CarDashboardPlugin.record(c,"draftSaved");
            return saved;
        } catch (JSONException badState) { return false; }
    }
    static synchronized boolean remove(Context c, String scope, String id) throws JSONException {
        if (!current(c,scope)) return false;
        JSONArray rows = list(c,scope);
        for (int i=0;i<rows.length();i++) if (id.equals(rows.getJSONObject(i).optString("id"))) {
            rows.remove(i);
            return storage(c).edit().putString(scope,rows.toString()).commit();
        }
        return true;
    }
}
