package com.meniviner.tankmalle;

import org.json.JSONObject;

final class CarSnapshot {
    static boolean fictional() { return false; }
    static boolean acceptsPrivate() { return false; }
    static JSONObject read(JSONObject ignored) { return new JSONObject(); }
}
