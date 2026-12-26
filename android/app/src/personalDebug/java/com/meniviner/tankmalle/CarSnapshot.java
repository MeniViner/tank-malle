package com.meniviner.tankmalle;

import org.json.*;

/** Only the personal debug variant accepts typed private fuel evidence. */
final class CarSnapshot {
    static boolean fictional() { return false; }
    static boolean acceptsPrivate() { return true; }
    static JSONObject read(JSONObject source) {
        JSONObject result = new JSONObject();
        if (source == null) return result;
        try {
            result.put("scope",source.getString("scope"));
            result.put("electric",source.optBoolean("electric"));
            if (source.optBoolean("electric")) return result;
            JSONArray stations = source.optJSONArray("stations"), clean = new JSONArray();
            for (CarStations.Station s : CarStations.history(stations)) {
                if (!s.id().matches("[0-9]{1,12}")) continue;
                JSONObject row = new JSONObject().put("id",s.id());
                if (s.priced()) row.put("lastPricePerLiter",s.lastPricePerLiter()).put("lastPriceDate",s.lastPriceDate());
                clean.put(row);
            }
            result.put("stations",clean);
            JSONObject r = source.optJSONObject("range");
            if (r != null) {
                JSONObject safe = new JSONObject();
                for (String key : new String[]{"asOf","liters","capacity","rate","reserve","rawLiters","from","gpsFrom",
                        "dayStart","dayEnd","dailyKm","dayKm","coverage","todayGps"}) {
                    if (r.opt(key) instanceof Number value && Double.isFinite(value.doubleValue())) safe.put(key,value);
                }
                safe.put("partialGps", r.optBoolean("partialGps"));
                result.put("range",safe);
            }
            return result;
        } catch (JSONException e) { return new JSONObject(); }
    }
}
