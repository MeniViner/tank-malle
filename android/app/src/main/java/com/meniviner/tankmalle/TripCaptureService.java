package com.meniviner.tankmalle;

import android.Manifest;
import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.*;
import android.os.*;
import androidx.car.app.connection.CarConnection;
import androidx.core.app.NotificationCompat;
import androidx.lifecycle.Observer;

/** Armed by a visible phone action. The idle service observes the connection without acquiring GPS. */
public final class TripCaptureService extends Service implements LocationListener {
    static final String PREFS = "car-driving";
    private static final String CHANNEL = "trip-distance";
    private static final int ID = 91372;
    static volatile String runningScope = "";
    static volatile String status = "off";
    private final TripSession session = new TripSession();
    private CarConnection connection;
    private LocationManager gps;
    private TripStore store;
    private String scope;
    private final Observer<Integer> observer = value -> projected(value != null && value == CarConnection.CONNECTION_TYPE_PROJECTION);

    @Override public void onCreate() {
        super.onCreate();
        gps = (LocationManager)getSystemService(LOCATION_SERVICE);
        store = new TripStore(this);
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "מדידת נסיעות", NotificationManager.IMPORTANCE_LOW));
    }
    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (intent == null || "stop".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        String requested = intent.getStringExtra("scope");
        if (requested == null || requested.isEmpty() || !requested.equals(getSharedPreferences(PREFS, 0).getString("scope", ""))) {
            stopSelf(); return START_NOT_STICKY;
        }
        if (connection != null && requested.equals(scope)) return START_NOT_STICKY;
        if (connection != null) {
            connection.getType().removeObserver(observer);
            gps.removeUpdates(this);
            finishSession();
        }
        scope = requested;
        try {
            startForeground(ID, notification("ממתין לחיבור Android Auto"));
        } catch (SecurityException denied) { stopSelf(); return START_NOT_STICKY; }
        runningScope = scope;
        status = "waiting";
        store.prune(System.currentTimeMillis());
        connection = new CarConnection(this);
        connection.getType().observeForever(observer);
        return START_NOT_STICKY;
    }
    private Notification notification(String text) {
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, TripCaptureService.class).setAction("stop"),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent open = PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_push)
                .setContentTitle("טנק מלא · מדידת נסיעות").setContentText(text).setOngoing(true)
                .setContentIntent(open).addAction(0, "כיבוי", stop).build();
    }
    private void projected(boolean active) {
        if (active == session.active()) return;
        if (active) {
            session.begin(System.currentTimeMillis(), SystemClock.elapsedRealtime());
        } else {
            gps.removeUpdates(this);
            finishSession();
        }
        String text = "ממתין לחיבור Android Auto";
        status = "waiting";
        if (active) {
            CarEntryReminders.onEntry(this);
            try {
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
                    throw new SecurityException();
                gps.requestLocationUpdates(LocationManager.GPS_PROVIDER, 8000, 0, this, Looper.getMainLooper());
                status = gps.isProviderEnabled(LocationManager.GPS_PROVIDER) ? "recording" : "no_gps";
                text = status.equals("recording") ? "מחובר · מודד מרחק כשהרכב בתנועה" : "המיקום במכשיר כבוי";
            } catch (SecurityException | IllegalArgumentException e) { status = "no_gps"; text = "אין גישה למיקום מדויק"; }
        }
        getSystemService(NotificationManager.class).notify(ID, notification(text));
    }
    @Override public void onLocationChanged(Location loc) {
        if (!selected()) { stopSelf(); return; }
        long elapsed = loc.getElapsedRealtimeNanos() / 1_000_000;
        if (SystemClock.elapsedRealtime() - elapsed > 30_000 || elapsed > SystemClock.elapsedRealtime()
                || Math.abs(System.currentTimeMillis() - loc.getTime()) > 30_000) return;
        TripMeter.Segment segment = session.accept(new TripMeter.Fix(loc.getTime(), elapsed, loc.getLatitude(), loc.getLongitude(),
                loc.hasAccuracy() ? loc.getAccuracy() : -1, loc.hasSpeed() ? loc.getSpeed() : -1));
        if (segment != null) store.append(scope, segment);
    }
    private boolean selected() {
        return scope != null && scope.equals(runningScope)
                && scope.equals(getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("scope", ""));
    }
    private void finishSession() {
        TripMeter.Segment gap = session.end(System.currentTimeMillis(), SystemClock.elapsedRealtime());
        if (gap != null && selected()) store.append(scope, gap);
    }
    @Override public void onProviderDisabled(String provider) {
        if (session.active()) { session.resetFix(); status = "no_gps"; }
    }
    @Override public void onProviderEnabled(String provider) {
        if (session.active()) { session.resetFix(); status = "recording"; }
    }
    @Override public void onStatusChanged(String provider, int state, Bundle extras) {}
    @Override public void onDestroy() {
        if (connection != null) connection.getType().removeObserver(observer);
        gps.removeUpdates(this);
        finishSession();
        store.close();
        runningScope = ""; status = "off";
        stopForeground(true);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
