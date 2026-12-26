package com.meniviner.tankmalle;

import org.json.JSONArray;
import org.json.JSONObject;

// The demo never reads a bound vehicle, sensor, trip database or private cache.
final class CarSnapshot {
    static boolean fictional() { return true; }
    static boolean acceptsPrivate() { return false; }
    static JSONObject read(JSONObject ignored) {
        long now = System.currentTimeMillis();
        try {
            return new JSONObject().put("scope","fiction").put("electric",false).put("asOf",now)
                .put("stations",new JSONArray()
                    .put(new JSONObject().put("id","2594").put("lastPricePerLiter",7.50)
                        .put("lastPriceDate",CarEntryReminders.day(now - 86_400_000)))
                    .put(new JSONObject().put("id","2254")))
                .put("range",new JSONObject().put("asOf",now).put("liters",26).put("capacity",50)
                    .put("reserve",5).put("rate",0.08));
        } catch (org.json.JSONException invalid) { return new JSONObject(); }
    }
}
