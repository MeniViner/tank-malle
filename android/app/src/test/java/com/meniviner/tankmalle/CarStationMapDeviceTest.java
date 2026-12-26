package com.meniviner.tankmalle;

import android.os.Looper;
import androidx.car.app.OnDoneCallback;
import androidx.car.app.model.*;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class CarStationMapDeviceTest {
    private final CarStations.Station home = new CarStations.Station("1","התחנה שלי",31.1,34.6,"",true,"","",7.25,"2024-01-01");
    private final CarStations.Station other = new CarStations.Station("2","תחנה אחרת",31.2,34.6,"",false);
    private final List<CarStations.Match> matches = List.of(new CarStations.Match(home,0),new CarStations.Match(other,1500));

    @Test public void hostRowsExposeDistancePinsPersonalPriceAndTheSelectedNavigationTarget() {
        AtomicReference<String> target = new AtomicReference<>();
        PlaceListMapTemplate map = CarStationMap.build(RuntimeEnvironment.getApplication(),"Map",new CarStations.Result(matches,2),null,target::set,null);
        assertFalse(map.isCurrentLocationEnabled());
        assertEquals(Action.BACK,map.getHeaderAction());
        List<Item> rows = map.getItemList().getItems();
        assertEquals(2,rows.size());
        Row first = (Row) rows.get(0), second = (Row) rows.get(1);
        assertTrue(first.getTexts().get(1).toString().contains("7.25"));
        assertEquals(1,second.getTexts().size());
        assertTrue(first.isBrowsable());
        assertTrue(first.getTexts().get(0).toString().contains("\u20660 "));
        assertTrue(second.getTexts().get(0).toString().contains("\u20661.5 "));
        Place place = first.getMetadata().getPlace();
        assertEquals(home.lat(),place.getLocation().getLatitude(),0);
        assertEquals(home.lon(),place.getLocation().getLongitude(),0);
        assertEquals(CarColor.BLUE,place.getMarker().getColor());
        assertEquals("2",second.getMetadata().getPlace().getMarker().getLabel().toString());
        second.getOnClickDelegate().sendClick(new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertEquals(other.key(),target.get());
    }

    @Test public void emptyResultsInvalidCoordinatesAndHostLimitsKeepTheMapUsable() {
        var bad = new CarStations.Match(new CarStations.Station("3","X",Double.NaN,0,"",true),20);
        var stale = new CarStations.Match(home,Double.NaN);
        var matches = new java.util.ArrayList<>(List.of(bad,stale));
        for (int i=0; i<50; i++) matches.add(new CarStations.Match(other,1500));
        var rows = CarStationMap.build(RuntimeEnvironment.getApplication(),"Map",new CarStations.Result(matches,52),
                null,s -> fail(),null).getItemList().getItems();
        assertEquals(12,rows.size());
        assertEquals("תחנה אחרת",((Row)rows.get(0)).getTitle().toString());
        var none = CarStationMap.build(RuntimeEnvironment.getApplication(),"Map",new CarStations.Result(List.of(),0),
                null,s -> fail(),null).getItemList();
        assertTrue(none.getItems().isEmpty());
        assertNotNull(none.getNoItemsMessage());
    }

    @Test public void mapUsageRequiresConsentForTheCurrentVehicle() throws Exception {
        var app = RuntimeEnvironment.getApplication();
        var prefs = CarDashboardPlugin.state(app);
        var data = new org.json.JSONObject().put("scope","owner/car").put("metrics",false)
            .put("asOf",System.currentTimeMillis()).put("schemaVersion",2).put("binding",1).put("generation",1);
        prefs.edit().putString("owner","owner").putLong("carBinding",1).putLong("carGeneration",1).putString("scope","owner/car").putString("dashboard",data.toString()).commit();
        CarDashboardPlugin.record(app,"mapShown");
        assertFalse(prefs.contains("mapShown"));
        prefs.edit().putString("dashboard",data.put("metrics",true).toString()).putString("scope","owner/other").commit();
        CarDashboardPlugin.record(app,"mapShown");
        assertFalse(prefs.contains("mapShown"));
        prefs.edit().putString("scope","owner/car").putString("dashboard",data.toString()).commit();
        CarDashboardPlugin.record(app,"mapShown");
        assertEquals(!CarSnapshot.fictional(),prefs.getBoolean("mapShown",false));
    }
}
