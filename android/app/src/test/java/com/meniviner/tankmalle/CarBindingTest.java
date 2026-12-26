package com.meniviner.tankmalle;

import android.content.*;
import com.getcapacitor.JSObject;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class CarBindingTest {
    private Context app;
    private SharedPreferences prefs;
    private long binding;
    private final String scope = "owner/car";
    @Before public void bind() {
        app = RuntimeEnvironment.getApplication();
        prefs = CarDashboardPlugin.state(app);
        binding = CarDashboardPlugin.bind(prefs,"owner",scope);
    }
    private JSONObject data(int generation) throws JSONException {
        return new JSONObject().put("schemaVersion",2).put("binding",binding).put("scope",scope)
            .put("asOf",System.currentTimeMillis()).put("generation",generation)
            .put("name","private").put("ledger","private").put("range",new JSONObject().put("lat",31))
            .put("stations",new JSONArray().put(new JSONObject().put("id","2594").put("lng",35)
                .put("lastPricePerLiter",7.5).put("lastPriceDate","2025-03-01")));
    }
    private boolean publish(JSONObject data) {
        return CarDashboardPlugin.accept(prefs,scope,data,null,new JSObject());
    }
    @Test public void invalidOldAndFutureSnapshotsAreRejected() throws Exception {
        assertFalse(publish(data(1).put("schemaVersion",1)));
        assertFalse(publish(data(1).put("asOf",System.currentTimeMillis()+120000)));
        assertFalse(publish(data(1).put("asOf",System.currentTimeMillis()-CarEntryReminders.WEEK)));
        assertFalse(publish(data(1).put("scope","other/car")));
        prefs.edit().putString("dashboard","{\"scope\":\"owner/car\",\"name\":\"private\"}").commit();
        assertFalse(CarDashboardPlugin.dashboard(app).toString().contains("private"));
        if (!CarSnapshot.fictional()) assertFalse(prefs.contains("dashboard"));
    }
    @Test public void noRealDataInDemoOrPublicProjection() throws Exception {
        boolean accepted = publish(data(2));
        String cached = prefs.getString("dashboard","");
        assertFalse(cached.contains("private") || cached.contains("lng") || cached.contains("lat"));
        assertEquals(!CarSnapshot.fictional(),accepted);
        if (CarSnapshot.fictional()) {
            assertEquals("fiction",CarDashboardPlugin.dashboard(app).getString("scope"));
            assertEquals("",cached);
        } else if (!CarSnapshot.acceptsPrivate()) {
            assertTrue(CarDashboardPlugin.dashboard(app).length()==0);
            assertFalse(cached.contains("stations") || cached.contains("range") || cached.contains("electric"));
        } else {
            assertEquals(7.5,CarDashboardPlugin.dashboard(app).getJSONArray("stations")
                .getJSONObject(0).getDouble("lastPricePerLiter"),0);
        }
    }
    @Test public void lateCallbacksIncludingReturnToSameVehicleCannotRestorePrivateData() throws Exception {
        publish(data(3));
        assertFalse(publish(data(2)));
        assertFalse(publish(data(3)));
        CarDashboardPlugin.bind(prefs,"owner","owner/other");
        assertFalse(prefs.contains("dashboard"));
        CarDashboardPlugin.bind(prefs,"owner",scope);
        assertFalse(publish(data(4)));
        CarDashboardPlugin.bind(prefs,"","");
        assertFalse(publish(data(5)));
        assertFalse(prefs.contains("phoneCalendar"));
    }
}
