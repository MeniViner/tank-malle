package com.meniviner.tankmalle;

import android.Manifest;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Phone notification on a projected connection or on opening the car app. All state is device-local. */
final class CarEntryReminders {
    private static final String TAG = "tank-malle-car-entry";
    private static final int ID = 91373;
    static final long WEEK = 7L * 86_400_000;
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(TAG, Context.MODE_PRIVATE); }
    static boolean enabled(Context c, String scope) { return prefs(c).getBoolean("on:" + scope, false); }
    static void cancel(Context c) { c.getSystemService(NotificationManager.class).cancel(TAG, ID); }
    static synchronized void setEnabled(Context c, String scope, boolean value) {
        prefs(c).edit().putBoolean("on:" + scope, value).apply();
        if (!value) cancel(c);
    }
    static synchronized void changeVehicle(Context c, boolean changedOwner) {
        cancel(c);
        if (changedOwner) prefs(c).edit().clear().apply();
    }
    static String day(long now) { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(now)); }
    static boolean fresh(long asOf, long now) { return asOf > 0 && now >= asOf && now - asOf < WEEK; }
    static boolean shouldNotify(boolean enabled, boolean allowed, String today, String lastDay, boolean hasReminder) {
        return enabled && allowed && hasReminder && !today.equals(lastDay);
    }
    static JSONArray rows(JSONObject data, long now) {
        if (!fresh(data.optLong("asOf"), now)) return null;
        JSONObject calendar = data.optJSONObject("remindersByDay");
        if (calendar != null) return calendar.optJSONArray(day(now));
        return day(now).equals(data.optString("day")) ? data.optJSONArray("reminders") : null;
    }
    static synchronized void onEntry(Context c) {
        JSONObject data = CarDashboardPlugin.dashboard(c);
        String scope = data.optString("scope");
        int slash = scope.indexOf('/');
        if (slash <= 0 || !enabled(c, scope)) return;
        long now = System.currentTimeMillis();
        String today = day(now);
        JSONArray items = rows(data, now);
        boolean allowed = (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(c,
                Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                && NotificationManagerCompat.from(c).areNotificationsEnabled();
        if (!shouldNotify(true, allowed, today, prefs(c).getString("last:" + scope, ""), items != null && items.length() > 0)) return;

        NotificationManager manager = c.getSystemService(NotificationManager.class);
        NotificationCategories.createChannels(c);
        for (int i = 0; i < items.length(); i++) {
            JSONObject row = items.optJSONObject(i);
            if (row == null || !row.optString("url").startsWith("/open?")) continue;
            HashMap<String,String> category = new HashMap<>();
            category.put("category", row.optString("category", "maintenance"));
            String channel = NotificationCategories.forMessage(c, category).optString("channel");
            if (Build.VERSION.SDK_INT >= 26) {
                android.app.NotificationChannel settings = manager.getNotificationChannel(channel);
                if (settings == null || settings.getImportance() == NotificationManager.IMPORTANCE_NONE) continue;
            }
            Intent intent = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    .putExtra(TankPushService.EXTRA_OWNER, scope.substring(0, slash)).putExtra(TankPushService.EXTRA_ROUTE, row.optString("url"));
            PendingIntent open = PendingIntent.getActivity(c, ID, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            try {
                manager.notify(TAG, ID, new NotificationCompat.Builder(c, channel)
                        .setSmallIcon(R.drawable.ic_push).setContentTitle(row.optString("title")).setContentText(row.optString("body"))
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(row.optString("body")))
                        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setLocalOnly(true).setOnlyAlertOnce(true)
                        .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(6 * 3_600_000L).build());
            } catch (SecurityException revoked) { return; }
            prefs(c).edit().putString("last:" + scope, today).apply();
            CarDashboardPlugin.record(c, "entryReminder");
            return;
        }
    }
}
