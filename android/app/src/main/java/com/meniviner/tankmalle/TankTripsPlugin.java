package com.meniviner.tankmalle;

import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TankTrips")
public final class TankTripsPlugin extends Plugin {
    private SharedPreferences prefs() { return getContext().getSharedPreferences(TripCaptureService.PREFS, 0); }
    private Intent intent() { return new Intent(getContext(), TripCaptureService.class); }
    private boolean current(String scope) { return scope != null && !scope.isEmpty() && scope.equals(prefs().getString("scope", "")); }

    @PluginMethod public void bind(PluginCall call) {
        String owner = call.getString("owner", ""), vehicle = call.getString("vehicle", "");
        String scope = owner.isEmpty() || vehicle.isEmpty() ? "" : owner + "/" + vehicle;
        SharedPreferences p = prefs();
        if (!scope.equals(p.getString("scope", "")) || !owner.equals(p.getString("owner", ""))) {
            p.edit().putString("scope", scope).remove("entryReminder").remove("dashboard").remove("shown").remove("insightsShown").remove("receiptShown").remove("vehicleShown").remove("quickShown").remove("draftSaved").remove("mapShown").remove("navigated").apply();
            CarEntryReminders.changeVehicle(getContext(), !owner.equals(p.getString("owner", "")));
            getContext().stopService(intent());
            if (!owner.equals(p.getString("owner", ""))) {
                ParkedStops.clearAccount(getContext());
                try (TripStore db = new TripStore(getContext())) { db.clear(null); }
            }
            p.edit().putString("owner", owner).apply();
        }
        call.resolve();
    }
    @PluginMethod public void start(PluginCall call) {
        String scope = call.getString("scope");
        if (!current(scope) || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) { call.reject("Precise location and a selected vehicle are required"); return; }
        try {
            ContextCompat.startForegroundService(getContext(), intent().putExtra("scope",scope));
            call.resolve();
        } catch (RuntimeException unavailable) { call.reject("Open the app to start measuring trips"); }
    }
    @PluginMethod public void stop(PluginCall call) {
        if (current(call.getString("scope"))) getContext().stopService(intent());
        call.resolve();
    }
    @PluginMethod public void clear(PluginCall call) {
        String scope = call.getString("scope");
        getActivity().runOnUiThread(() -> {
            if (current(scope)) {
                TripCaptureService.runningScope = "";
                getContext().stopService(intent());
                try (TripStore db = new TripStore(getContext())) { db.clear(scope); }
            }
            call.resolve();
        });
    }
    @PluginMethod public void read(PluginCall call) {
        String scope = call.getString("scope");
        if (!current(scope)) { call.reject("Vehicle changed"); return; }
        try (TripStore db = new TripStore(getContext())) {
            JSObject result = new JSObject();
            result.put("status", scope.equals(TripCaptureService.runningScope) ? TripCaptureService.status : "off");
            result.put("trips", db.read(scope));
            call.resolve(result);
        } catch (Exception e) { call.reject("Unable to read trip measurements"); }
    }
}
