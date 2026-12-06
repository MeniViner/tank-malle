package com.meniviner.tankmalle;

import android.content.Context;
import android.location.Location;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, manifest = Config.NONE)
public class ParkedStopsDeviceTest {
    private Context c;
    private final String scope="a/v";
    @Before public void select() {
        c=RuntimeEnvironment.getApplication();
        CarDashboardPlugin.state(c).edit().putString("scope",scope).commit();
    }
    @Test public void debouncesSameStopButKeepsDifferentStationAndFullQueue() throws Exception {
        var a=new CarStations.Station("a","A",31,35,"",false);
        var b=new CarStations.Station("b","B",31.01,35,"",false);
        assertTrue(ParkedStops.mark(c,scope,"fillup",a,null,100));
        assertTrue(ParkedStops.mark(c,scope,"fillup",a,null,101));
        assertTrue(ParkedStops.mark(c,scope,"fillup",b,null,102));
        String first=ParkedStops.list(c,scope).getJSONObject(0).getString("id");
        for(int i=1;i<=62;i++) assertTrue(ParkedStops.mark(c,scope,"issue",null,null,i*10000L));
        assertFalse(ParkedStops.mark(c,scope,"expense",null,null,900000));
        assertEquals(64,ParkedStops.list(c,scope).length());
        assertEquals(first,ParkedStops.list(c,scope).getJSONObject(0).getString("id"));
        assertTrue(ParkedStops.remove(c,scope,first));
        assertTrue(ParkedStops.mark(c,scope,"expense",null,null,900000));
    }
    @Test public void aMalformedSiblingDoesNotBlockRemovalOrExposeADifferentCar() throws Exception {
        Location point=new Location("gps");
        point.setLatitude(31.345678); point.setLongitude(34.567891);
        ParkedStops.mark(c,scope,"issue",null,point,1000);
        ParkedStops.mark(c,scope,"fillup",null,point,1500);
        JSONArray items=ParkedStops.list(c,scope);
        assertEquals(31.3457,items.getJSONObject(0).getJSONObject("point").getDouble("lat"),.000001);
        assertFalse(items.getJSONObject(1).has("point"));
        String id=items.getJSONObject(0).getString("id");
        JSONArray mixed=new JSONArray().put(JSONObject.NULL).put(new JSONObject()).put(items.get(0)).put(items.get(1));
        c.getSharedPreferences("parked-stops",0).edit().putString(scope,mixed.toString()).commit();
        assertEquals(2,ParkedStops.list(c,scope).length());
        assertTrue(ParkedStops.remove(c,scope,id));
        assertEquals(1,ParkedStops.list(c,scope).length());
        CarDashboardPlugin.state(c).edit().putString("scope","b/v").commit();
        assertEquals(0,ParkedStops.list(c,scope).length());
        assertFalse(ParkedStops.remove(c,scope,id));
        ParkedStops.clearAccount(c);
        CarDashboardPlugin.state(c).edit().putString("scope",scope).commit();
        assertEquals(0,ParkedStops.list(c,scope).length());
    }
}
