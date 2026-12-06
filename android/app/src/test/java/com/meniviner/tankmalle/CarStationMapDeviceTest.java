package com.meniviner.tankmalle;

import android.os.Looper;
import android.text.Spanned;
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
    private final CarStations.Station home = new CarStations.Station("1","התחנה שלי",31.1,34.6,"שילמת 7.25 לליטר",true);
    private final CarStations.Station other = new CarStations.Station("2","תחנה אחרת",31.2,34.6,"",false);
    private final List<CarStations.Match> matches = List.of(new CarStations.Match(home,0),new CarStations.Match(other,1500));

    private Distance distance(Row row) {
        Spanned text = (Spanned) row.getTexts().get(0).toCharSequence();
        DistanceSpan[] spans = text.getSpans(0,text.length(),DistanceSpan.class);
        assertEquals(1,spans.length);
        return spans[0].getDistance();
    }

    @Test public void hostRowsExposeDistancePinsPersonalPriceAndTheSelectedNavigationTarget() {
        AtomicReference<CarStations.Station> target = new AtomicReference<>();
        PlaceListMapTemplate map = CarStationMap.build(matches,6,true,target::set);
        assertTrue(map.isCurrentLocationEnabled());
        assertEquals(Action.BACK,map.getHeaderAction());
        List<Item> rows = map.getItemList().getItems();
        assertEquals(2,rows.size());
        Row first = (Row) rows.get(0), second = (Row) rows.get(1);
        assertEquals(home.paid(),first.getTexts().get(1).toString());
        assertEquals(1,second.getTexts().size());
        assertEquals(Distance.UNIT_METERS,distance(first).getDisplayUnit());
        assertEquals(0,distance(first).getDisplayDistance(),0);
        assertEquals(Distance.UNIT_KILOMETERS_P1,distance(second).getDisplayUnit());
        assertEquals(1.5,distance(second).getDisplayDistance(),0);
        Place place = first.getMetadata().getPlace();
        assertEquals(home.lat(),place.getLocation().getLatitude(),0);
        assertEquals(home.lon(),place.getLocation().getLongitude(),0);
        assertEquals(CarColor.BLUE,place.getMarker().getColor());
        assertEquals("2",second.getMetadata().getPlace().getMarker().getLabel().toString());
        second.getOnClickDelegate().sendClick(new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertEquals(other,target.get());
    }

    @Test public void losingPermissionEmptyResultsAndHostLimitsKeepTheMapUsable() {
        PlaceListMapTemplate lost = CarStationMap.build(matches,6,false,s -> fail());
        assertFalse(lost.isCurrentLocationEnabled());
        assertTrue(lost.getItemList().getItems().isEmpty());
        assertTrue(lost.getItemList().getNoItemsMessage().toString().contains("מהיומן"));
        var bad = new CarStations.Match(new CarStations.Station("3","X",Double.NaN,0,"",true),20);
        var stale = new CarStations.Match(home,Double.NaN);
        var rows = CarStationMap.build(List.of(bad,stale,matches.get(1),matches.get(0)),1,true,s -> fail()).getItemList().getItems();
        assertEquals(1,rows.size());
        assertEquals("תחנה אחרת",((Row)rows.get(0)).getTitle().toString());
        var none = CarStationMap.build(List.of(),6,true,s -> fail()).getItemList();
        assertTrue(none.getNoItemsMessage().toString().contains("באזור"));
        assertTrue(CarStationMap.build(matches,0,true,s -> fail()).getItemList().getItems().isEmpty());
    }

    @Test public void mapUsageRequiresConsentForTheCurrentVehicle() throws Exception {
        var app = RuntimeEnvironment.getApplication();
        var prefs = CarDashboardPlugin.state(app);
        var data = new org.json.JSONObject().put("scope","owner/car").put("metrics",false);
        prefs.edit().putString("scope","owner/car").putString("dashboard",data.toString()).commit();
        CarDashboardPlugin.record(app,"mapShown");
        assertFalse(prefs.contains("mapShown"));
        prefs.edit().putString("dashboard",data.put("metrics",true).toString()).putString("scope","owner/other").commit();
        CarDashboardPlugin.record(app,"mapShown");
        assertFalse(prefs.contains("mapShown"));
        prefs.edit().putString("scope","owner/car").commit();
        CarDashboardPlugin.record(app,"mapShown");
        assertTrue(prefs.getBoolean("mapShown",false));
    }
}
