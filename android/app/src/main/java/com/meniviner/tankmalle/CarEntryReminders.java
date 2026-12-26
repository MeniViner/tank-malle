package com.meniviner.tankmalle;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.net.Uri;
import android.service.notification.StatusBarNotification;
import java.util.Calendar;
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
    static long lifetime(long now) {
        Calendar midnight = Calendar.getInstance();
        midnight.setTimeInMillis(now);
        midnight.add(Calendar.DATE,1);
        midnight.set(Calendar.HOUR_OF_DAY,0); midnight.set(Calendar.MINUTE,0);
        midnight.set(Calendar.SECOND,0); midnight.set(Calendar.MILLISECOND,0);
        return Math.min(6*3_600_000L, midnight.getTimeInMillis()-now);
    }
    private static boolean allowed(Context c) {
        return (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(c,
                Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                && NotificationManagerCompat.from(c).areNotificationsEnabled();
    }
    private static boolean matchesVehicle(JSONObject row, String vehicle) {
        if (row == null || row.optString("occurrence").isEmpty() || row.optString("title").isEmpty()) return false;
        Uri route = Uri.parse(row.optString("url"));
        if (route.getScheme() != null || route.getAuthority() != null || !"/open".equals(route.getEncodedPath())
                || !vehicle.equals(route.getQueryParameter("vehicle"))) return false;
        String to = route.getQueryParameter("to");
        if (to == null) return false;
        Uri target = Uri.parse(to);
        if (target.getScheme() != null || target.getAuthority() != null) return false;
        String category = row.optString("category");
        if ("maintenance".equals(category)) return target.getPathSegments().size() == 3
                && to.startsWith("/vehicle/reminders/");
        if (!"inspection".equals(category) && !"mandatory".equals(category) && !"coverage".equals(category)) return false;
        return "/vehicle".equals(target.getEncodedPath()) && vehicle.equals(target.getQueryParameter("vehicle"))
                && ("inspection".equals(category) ? "test" : category).equals(target.getQueryParameter("doc"));
    }
    static synchronized void reconcile(Context c) {
        long now = System.currentTimeMillis();
        JSONObject data = CarDashboardPlugin.phoneReminders(c);
        String scope = data.optString("scope");
        int slash = scope.indexOf('/');
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        for (StatusBarNotification item : manager.getActiveNotifications()) {
            if (item.getId() != ID || !TAG.equals(item.getTag())) continue;
            Notification sent = item.getNotification();
            if (Build.VERSION.SDK_INT >= 26) {
                android.app.NotificationChannel channel = manager.getNotificationChannel(sent.getChannelId());
                if (channel == null || channel.getImportance() == NotificationManager.IMPORTANCE_NONE) { cancel(c); return; }
            }
            Bundle fields = sent.extras;
            JSONArray candidates = rows(data,now);
            if (fields != null && slash > 0 && enabled(c,scope) && allowed(c) && candidates != null
                    && scope.equals(fields.getString("carScope")) && day(now).equals(fields.getString("carDay"))) {
                for (int i=0;i<candidates.length();i++) {
                    JSONObject row = candidates.optJSONObject(i);
                    if (matchesVehicle(row,scope.substring(slash+1)) && row.optString("occurrence").equals(fields.getString("carOccurrence"))
                            && row.optString("url").equals(fields.getString("carRoute"))
                            && row.optString("title").contentEquals(fields.getCharSequence(Notification.EXTRA_TITLE,""))
                            && row.optString("body").contentEquals(fields.getCharSequence(Notification.EXTRA_TEXT,""))) return;
                }
            }
            cancel(c);
            return;
        }
    }
    static synchronized void onEntry(Context c) {
        reconcile(c);
        JSONObject data = CarDashboardPlugin.phoneReminders(c);
        String scope = data.optString("scope");
        int slash = scope.indexOf('/');
        if (slash <= 0 || !enabled(c, scope)) return;
        long now = System.currentTimeMillis();
        String today = day(now);
        JSONArray items = rows(data, now);
        if (!shouldNotify(true, allowed(c), today, prefs(c).getString("last:" + scope, ""), items != null && items.length() > 0)) return;

        NotificationManager manager = c.getSystemService(NotificationManager.class);
        NotificationCategories.createChannels(c);
        for (int i = 0; i < items.length(); i++) {
            JSONObject row = items.optJSONObject(i);
            if (!matchesVehicle(row,scope.substring(slash+1))) continue;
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
            Bundle fields = new Bundle();
            fields.putString("carScope",scope); fields.putString("carDay",today);
            fields.putString("carOccurrence",row.optString("occurrence")); fields.putString("carRoute",row.optString("url"));
            try {
                manager.notify(TAG, ID, new NotificationCompat.Builder(c, channel)
                        .setSmallIcon(R.drawable.ic_push).setContentTitle(row.optString("title")).setContentText(row.optString("body"))
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(row.optString("body")))
                        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setLocalOnly(true).setOnlyAlertOnce(true)
                        .addExtras(fields).setContentIntent(open).setAutoCancel(true).setTimeoutAfter(lifetime(now)).build());
            } catch (SecurityException revoked) { return; }
            prefs(c).edit().putString("last:" + scope, today).apply();
            CarDashboardPlugin.record(c, "entryReminder");
            return;
        }
    }
}
