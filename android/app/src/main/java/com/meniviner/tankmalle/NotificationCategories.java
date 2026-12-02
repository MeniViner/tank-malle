package com.meniviner.tankmalle;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Map;

final class NotificationCategories {
    private static JSONObject catalog;

    private static synchronized JSONObject catalog(Context context) {
        if (catalog == null) {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                    context.getResources().openRawResource(R.raw.notification_categories), StandardCharsets.UTF_8))) {
                StringBuilder json = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) json.append(line);
                catalog = new JSONObject(json.toString());
            } catch (IOException | JSONException error) {
                throw new IllegalStateException("Invalid bundled notification categories", error);
            }
        }
        return catalog;
    }

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        JSONObject categories = catalog(context);
        NotificationChannel legacy = manager.getNotificationChannel("tank-malle-reminders");
        if (legacy == null) legacy = manager.getNotificationChannel("default");
        for (Iterator<String> keys = categories.keys(); keys.hasNext();) {
            JSONObject row = categories.optJSONObject(keys.next());
            String id = row.optString("channel");
            String name = row.optString("title");
            NotificationChannel channel = manager.getNotificationChannel(id);
            if (channel != null) {
                if (name.contentEquals(channel.getName())) continue;
                channel.setName(name);
            } else {
                channel = new NotificationChannel(id, name, legacy == null ? NotificationManager.IMPORTANCE_HIGH : legacy.getImportance());
                if (legacy != null) {
                    channel.setSound(legacy.getSound(), legacy.getAudioAttributes());
                    channel.setVibrationPattern(legacy.getVibrationPattern());
                    channel.enableVibration(legacy.shouldVibrate());
                    channel.setLockscreenVisibility(legacy.getLockscreenVisibility());
                    channel.setShowBadge(legacy.canShowBadge());
                }
            }
            manager.createNotificationChannel(channel);
        }
    }

    static JSONObject forMessage(Context context, Map<String, String> data) {
        JSONObject categories = catalog(context);
        String key = data.get("category");
        if (key == null) {
            // Messages queued before the category rollout still have a route or public price fields.
            String to = Uri.parse(data.get("route")).getQueryParameter("to");
            if ("test".equals(data.get("event"))) key = "test";
            else if (data.containsKey("priceTitle") || "/".equals(to)) key = "price";
            else if (to != null && to.startsWith("/vehicle/reminders/")) key = "maintenance";
            else if (data.get("event").startsWith("digest:")) key = "summary";
            else if (to != null && to.startsWith("/vehicle?")) {
                String doc = Uri.parse(to).getQueryParameter("doc");
                if ("test".equals(doc)) key = "inspection";
                if ("mandatory".equals(doc) || "coverage".equals(doc)) key = doc;
            }
        }
        return categories.optJSONObject(key != null && categories.has(key) ? key : "general");
    }
}
