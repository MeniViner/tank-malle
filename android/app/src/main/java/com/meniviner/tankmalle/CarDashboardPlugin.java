package com.meniviner.tankmalle;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name="CarDashboard")
public final class CarDashboardPlugin extends Plugin {
    static SharedPreferences state(Context c) { return c.getSharedPreferences(TripCaptureService.PREFS,0); }
    private static boolean matches(SharedPreferences prefs, JSONObject data) {
        String scope = prefs.getString("scope","");
        String owner = prefs.getString("owner","");
        return !owner.isEmpty() && scope.startsWith(owner+"/") && scope.length()>owner.length()+1 &&
                scope.equals(data.optString("scope")) && data.optInt("schemaVersion")==2 &&
                data.optLong("binding")>0 && data.optLong("binding")==prefs.getLong("carBinding",0) &&
                data.optLong("generation")>0 && CarEntryReminders.fresh(data.optLong("asOf"),System.currentTimeMillis());
    }
    private static synchronized JSONObject cached(Context c, String key) {
        SharedPreferences p = state(c);
        try {
            JSONObject data = new JSONObject(p.getString(key,"{}"));
            if (matches(p,data) && data.optLong("generation")==p.getLong("carGeneration",0)) return data;
        } catch (org.json.JSONException ignored) {}
        if (p.contains(key)) p.edit().remove(key).apply();
        return new JSONObject();
    }
    static JSONObject phoneReminders(Context c) { return cached(c,"phoneCalendar"); }
    static JSONObject dashboard(Context c) {
        if (CarSnapshot.fictional()) return CarSnapshot.read(null);
        JSONObject data = cached(c,"dashboard");
        return CarSnapshot.read(data);
    }
    static synchronized long bind(SharedPreferences p, String owner, String scope) {
        long binding = p.getLong("carBinding",0)+1;
        SharedPreferences.Editor editor = p.edit().putLong("carBinding",binding).putLong("carGeneration",0)
            .putString("owner",owner).putString("scope",scope).remove("dashboard").remove("phoneCalendar");
        if (scope.isEmpty() || !scope.equals(p.getString("scope",""))) {
            for (String key : new String[]{"entryReminder","shown","insightsShown","receiptShown",
                    "vehicleShown","quickShown","draftSaved","mapShown","navigated"}) editor.remove(key);
        }
        editor.apply();
        return binding;
    }
    static synchronized void record(Context c, String key) {
        if (CarSnapshot.fictional() || !cached(c,"dashboard").optBoolean("metrics")) return;
        SharedPreferences prefs=state(c);
        if ("quickShown".equals(key) || "draftSaved".equals(key)) {
            int count=pending(prefs,key);
            prefs.edit().putInt(key,count==Integer.MAX_VALUE ? count : count+1).apply();
        } else prefs.edit().putBoolean(key,true).apply();
    }
    static int pending(SharedPreferences prefs,String key) {
        Object value=prefs.getAll().get(key);
        // Migrate an unsent flag from the previous app build.
        return value instanceof Integer count ? Math.max(0,count) : Boolean.TRUE.equals(value) ? 1 : 0;
    }
    @PluginMethod public void entryReminder(PluginCall call) {
        String scope = call.getString("scope", "");
        if (scope.isEmpty() || !scope.equals(state(getContext()).getString("scope", ""))) {
            call.reject("Vehicle changed");
            return;
        }
        Boolean value = call.getBoolean("enabled");
        if (value != null) CarEntryReminders.setEnabled(getContext(), scope, value);
        JSObject result = new JSObject();
        result.put("enabled", CarEntryReminders.enabled(getContext(), scope));
        call.resolve(result);
    }
    @PluginMethod public void stops(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("items",ParkedStops.list(getContext(),call.getString("scope","")));
            call.resolve(result);
        } catch (Exception e) { call.reject("Unable to read parked drafts"); }
    }
    @PluginMethod public void finishStop(PluginCall call) {
        try {
            if (ParkedStops.remove(getContext(),call.getString("scope",""),call.getString("id",""))) call.resolve();
            else call.reject("Unable to remove parked draft");
        } catch (Exception e) { call.reject("Unable to remove parked draft"); }
    }
    private static void drainEvents(SharedPreferences prefs, JSONObject data, JSObject events, SharedPreferences.Editor editor) {
        events.put("entryReminder",data.optBoolean("metrics") && prefs.getBoolean("entryReminder",false));
        events.put("shown",data.optBoolean("metrics") && prefs.getBoolean("shown",false));
        events.put("insightsShown",data.optBoolean("metrics") && prefs.getBoolean("insightsShown",false));
        events.put("receiptShown",data.optBoolean("metrics") && prefs.getBoolean("receiptShown",false));
        events.put("vehicleShown",data.optBoolean("metrics") && prefs.getBoolean("vehicleShown",false));
        events.put("quickShown",data.optBoolean("metrics") ? pending(prefs,"quickShown") : 0);
        events.put("draftSaved",data.optBoolean("metrics") ? pending(prefs,"draftSaved") : 0);
        events.put("mapShown",data.optBoolean("metrics") && prefs.getBoolean("mapShown",false));
        events.put("navigated",data.optBoolean("metrics") && prefs.getBoolean("navigated",false));
        editor.remove("shown").remove("insightsShown").remove("receiptShown").remove("vehicleShown").remove("quickShown").remove("draftSaved").remove("mapShown").remove("navigated").remove("entryReminder");
    }
    static synchronized boolean accept(SharedPreferences p, String scope, JSONObject data, JSONObject calendar, JSObject events) {
        if (CarSnapshot.fictional() || data == null || !scope.equals(data.optString("scope")) || !matches(p,data) ||
                data.optLong("generation") <= p.getLong("carGeneration",0)) return false;
        try {
            JSONObject clean = CarSnapshot.read(data);
            JSONObject phone = new JSONObject();
            for (String key : new String[]{"schemaVersion","binding","scope","generation","asOf"}) {
                clean.put(key,data.get(key));
                phone.put(key,data.get(key));
            }
            clean.put("metrics",Boolean.TRUE.equals(data.opt("metrics")));
            if (calendar != null && calendar.length() <= 7 && calendar.toString().length() <= 131072)
                phone.put("remindersByDay",calendar);
            SharedPreferences.Editor editor = p.edit().putLong("carGeneration",data.getLong("generation"))
                .putString("dashboard",clean.toString()).putString("phoneCalendar",phone.toString());
            drainEvents(p,clean,events,editor);
            editor.apply();
            return true;
        } catch (org.json.JSONException invalid) { return false; }
    }
    @PluginMethod public void publish(PluginCall call) {
        JSObject events = new JSObject();
        if (accept(state(getContext()),call.getString("scope",""),call.getObject("dashboard"),
                call.getObject("remindersByDay"),events)) CarEntryReminders.reconcile(getContext());
        call.resolve(events);
    }
}
