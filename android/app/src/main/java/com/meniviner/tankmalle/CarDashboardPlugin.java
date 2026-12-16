package com.meniviner.tankmalle;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name="CarDashboard")
public final class CarDashboardPlugin extends Plugin {
    static SharedPreferences state(Context c) { return c.getSharedPreferences(TripCaptureService.PREFS,0); }
    static JSONObject dashboard(Context c) {
        SharedPreferences prefs = state(c);
        try {
            JSONObject data = new JSONObject(prefs.getString("dashboard","{}"));
            if (!data.optString("scope").isEmpty() && data.optString("scope").equals(prefs.getString("scope",""))) return data;
        } catch (Exception ignored) { }
        return new JSONObject();
    }
    static synchronized void record(Context c, String key) {
        if (dashboard(c).optBoolean("metrics")) state(c).edit().putBoolean(key, true).apply();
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
    @PluginMethod public void publish(PluginCall call) {
        String scope = call.getString("scope","");
        JSObject data = call.getObject("dashboard");
        JSObject events = new JSObject();
        synchronized (CarDashboardPlugin.class) {
            if (!scope.isEmpty() && scope.equals(state(getContext()).getString("scope","")) && data != null && scope.equals(data.optString("scope"))) {
                SharedPreferences prefs = state(getContext());
                events.put("entryReminder",data.optBoolean("metrics") && prefs.getBoolean("entryReminder",false));
                events.put("shown",data.optBoolean("metrics") && prefs.getBoolean("shown",false));
                events.put("insightsShown",data.optBoolean("metrics") && prefs.getBoolean("insightsShown",false));
                events.put("receiptShown",data.optBoolean("metrics") && prefs.getBoolean("receiptShown",false));
                events.put("vehicleShown",data.optBoolean("metrics") && prefs.getBoolean("vehicleShown",false));
                events.put("quickShown",data.optBoolean("metrics") && prefs.getBoolean("quickShown",false));
                events.put("draftSaved",data.optBoolean("metrics") && prefs.getBoolean("draftSaved",false));
                events.put("mapShown",data.optBoolean("metrics") && prefs.getBoolean("mapShown",false));
                events.put("navigated",data.optBoolean("metrics") && prefs.getBoolean("navigated",false));
                prefs.edit().putString("dashboard", data.toString()).remove("shown").remove("insightsShown").remove("receiptShown").remove("vehicleShown").remove("quickShown").remove("draftSaved").remove("mapShown").remove("navigated").remove("entryReminder").apply();
            }
        }
        CarEntryReminders.reconcile(getContext());
        call.resolve(events);
    }
}
