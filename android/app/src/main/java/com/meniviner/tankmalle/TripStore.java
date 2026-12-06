package com.meniviner.tankmalle;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The database contains vehicle-scoped distances only. Raw fixes live in TripMeter memory. */
final class TripStore extends SQLiteOpenHelper {
    static final long RETENTION_MS = 90L * 86_400_000;
    private static final long BUCKET_MS = 300_000;
    TripStore(Context context) { super(context, "trip-distance.db", null, 1); }
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE distance (scope TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL, km REAL NOT NULL, PRIMARY KEY(scope,start))");
    }
    @Override public void onUpgrade(SQLiteDatabase db, int before, int after) {}

    void prune(long now) { getWritableDatabase().delete("distance", "end < ?", new String[]{Long.toString(now - RETENTION_MS)}); }
    void clear(String scope) {
        getWritableDatabase().delete("distance", scope == null ? null : "scope = ?", scope == null ? null : new String[]{scope});
    }

    void append(String scope, TripMeter.Segment segment) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            try (Cursor c = db.rawQuery("SELECT start,end,km FROM distance WHERE scope=? ORDER BY start DESC LIMIT 1", new String[]{scope})) {
                if (c.moveToFirst()) {
                    long start = c.getLong(0), end = c.getLong(1);
                    if (end > segment.start()) return; // Duplicate callback or clock rollback.
                    if (end == segment.start() && start / BUCKET_MS == segment.end() / BUCKET_MS) {
                        db.execSQL("UPDATE distance SET end=?,km=? WHERE scope=? AND start=?",
                                new Object[]{segment.end(), c.getDouble(2) + segment.km(), scope, start});
                        db.setTransactionSuccessful();
                        return;
                    }
                }
            }
            ContentValues values = new ContentValues();
            values.put("scope", scope); values.put("start", segment.start());
            values.put("end", segment.end()); values.put("km", segment.km());
            db.insertOrThrow("distance", null, values);
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    double sum(String scope, long from, long through) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT SUM(km) FROM distance WHERE scope=? AND start>=? AND end<=?",
                new String[]{scope, Long.toString(from), Long.toString(through)})) {
            return c.moveToFirst() ? c.getDouble(0) : 0;
        }
    }

    JSONArray read(String scope) throws JSONException {
        prune(System.currentTimeMillis());
        JSONArray rows = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT start,end,km FROM distance WHERE scope=? AND end>=? ORDER BY start",
                new String[]{scope, Long.toString(System.currentTimeMillis() - RETENTION_MS)})) {
            while (c.moveToNext()) rows.put(new JSONObject().put("start", c.getLong(0)).put("end", c.getLong(1)).put("km", c.getDouble(2)));
        }
        return rows;
    }
}
