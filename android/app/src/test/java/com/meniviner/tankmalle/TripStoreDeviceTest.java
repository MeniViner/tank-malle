package com.meniviner.tankmalle;

import android.content.Context;
import org.json.JSONArray;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, manifest = Config.NONE)
public class TripStoreDeviceTest {
    @Test public void persistedGapsDoNotMergeIntoDistanceAcrossProcessReopen() throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        long start = (System.currentTimeMillis() / 300000 - 1) * 300000;
        try (TripStore store = new TripStore(context)) {
            store.append("a/1", new TripMeter.Segment(start, start+10000, .1));
            store.append("a/1", new TripMeter.Segment(start+10000, start+130000, 0));
            store.append("a/1", new TripMeter.Segment(start+130000, start+140000, .1));
            store.append("a/1", new TripMeter.Segment(start+130000, start+140000, .1));
            store.append("b/2", new TripMeter.Segment(start, start+10000, .06));
        }
        try (TripStore store = new TripStore(context)) {
            JSONArray rows = store.read("a/1");
            assertEquals(3, rows.length());
            assertTrue(rows.getJSONObject(1).getBoolean("gap"));
            assertEquals(.1, rows.getJSONObject(2).getDouble("km"), .0001);
            store.clear("a/1");
            assertEquals(0, store.read("a/1").length());
            assertEquals(1, store.read("b/2").length());
        }
    }
    @Test public void readPrunesExpiredDistanceAndPreservesExistingPositiveBuckets() throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        long now = System.currentTimeMillis();
        try (TripStore store = new TripStore(context)) {
            long old = now - TripStore.RETENTION_MS - 10000;
            store.append("a/v", new TripMeter.Segment(old-1000, old, .01));
            store.append("a/v", new TripMeter.Segment(now-10000, now, .08));
            JSONArray rows = store.read("a/v");
            assertEquals(1, rows.length());
            assertFalse(rows.getJSONObject(0).optBoolean("gap"));
            assertEquals(.08, rows.getJSONObject(0).getDouble("km"), .00001);
        }
    }
}
