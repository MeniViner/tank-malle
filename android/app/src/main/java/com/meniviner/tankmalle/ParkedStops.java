package com.meniviner.tankmalle;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.UUID;
import org.json.*;

/** Bounded, timestamped drafts. A second click or closing a screen cannot make a purchase. */
final class ParkedStops {
    private static SharedPreferences storage(Context c) { return c.getSharedPreferences("parked-stops",0); }
    static synchronized void clearAccount(Context c) { storage(c).edit().clear().commit(); }
    static synchronized JSONArray list(Context c, String scope) throws JSONException {
        if (scope.isEmpty() || !scope.equals(CarDashboardPlugin.state(c).getString("scope",""))) return new JSONArray();
        return new JSONArray(storage(c).getString(scope,"[]"));
    }
    static synchronized boolean mark(Context c, String scope, String kind, CarStations.Station station, long now) {
        if (scope.isEmpty() || !scope.equals(CarDashboardPlugin.state(c).getString("scope",""))) return false;
        try {
            JSONArray rows = list(c,scope);
            JSONObject last = rows.optJSONObject(rows.length()-1);
            if (last != null && kind.equals(last.optString("kind")) && now-last.optLong("at") >= 0 && now-last.optLong("at") < 10_000) return true;
            if (rows.length() >= 64) return false;
            JSONObject row = new JSONObject().put("id",UUID.randomUUID().toString()).put("at",now).put("kind",kind);
            if (station != null) row.put("station",new JSONObject().put("name",station.name()).put("stationId",station.id())
                    .put("lat",station.lat()).put("lng",station.lon()));
            rows.put(row);
            return storage(c).edit().putString(scope,rows.toString()).commit();
        } catch (JSONException badState) { return false; }
    }
    static synchronized boolean remove(Context c, String scope, String id) throws JSONException {
        JSONArray rows = list(c,scope);
        for (int i=0;i<rows.length();i++) if (id.equals(rows.getJSONObject(i).optString("id"))) {
            rows.remove(i);
            return storage(c).edit().putString(scope,rows.toString()).commit();
        }
        return true;
    }
}
