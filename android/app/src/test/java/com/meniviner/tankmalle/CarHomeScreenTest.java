package com.meniviner.tankmalle;

import android.Manifest;
import android.app.Application;
import android.location.Location;
import android.location.LocationManager;
import android.os.Looper;
import android.os.SystemClock;
import androidx.car.app.HandshakeInfo;
import androidx.car.app.OnDoneCallback;
import androidx.car.app.model.*;
import androidx.car.app.serialization.Bundleable;
import androidx.car.app.testing.TestCarContext;
import androidx.car.app.testing.TestScreenManager;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class CarHomeScreenTest {
    Application app;
    TestCarContext context;
    JSONObject data;

    @Before public void createHost() throws Exception {
        app = RuntimeEnvironment.getApplication();
        context = TestCarContext.createCarContext(app);
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 1));
        long now = System.currentTimeMillis();
        data = new JSONObject().put("scope", "sample/car").put("name", "המשפחתית")
                .put("asOf", now).put("day", CarEntryReminders.day(now))
                .put("reminders", new JSONArray().put(new JSONObject().put("title", "בדיקת בלמים").put("body", "בעוד שבוע")))
                .put("stations", new JSONArray().put(new JSONObject().put("id","1").put("name","תחנת הבית")
                        .put("lat",32.09).put("lng",34.78).put("paid","שילמת 7.25 ₪ לליטר")))
                .put("receipts", new JSONArray().put(new JSONObject().put("title","תחנת הבית").put("body","35 ליטר")));
        CarDashboardPlugin.state(app).edit().putString("scope","sample/car").putString("dashboard",data.toString()).commit();
    }

    StationCarScreen screen(StationCarScreen.Page page) { return new StationCarScreen(context, page); }
    void locate(StationCarScreen screen, double latitude) {
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION);
        Location fix = new Location("gps");
        fix.setLatitude(latitude);
        fix.setLongitude(34.78);
        fix.setAccuracy(8);
        fix.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        screen.onLocationChanged(fix);
    }
    static void click(OnClickDelegate click) {
        click.sendClick(new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }
    StationCarScreen latest() {
        var pushed = context.getCarService(TestScreenManager.class).getScreensPushed();
        return (StationCarScreen) pushed.get(pushed.size() - 1);
    }

    @Test public void homeIconsAndStableDestinationsReachVehicleDataAndParkedJournal() throws Exception {
        var grid = (GridTemplate) Bundleable.create(screen(StationCarScreen.Page.HOME).onGetTemplate()).get();
        var items = grid.getSingleList().getItems();
        assertEquals(4, items.size());
        for (Item item : items) assertNotNull(((GridItem)item).getImage());
        click(((GridItem)items.get(2)).getOnClickDelegate());
        var vehicle = (ListTemplate)latest().onGetTemplate();
        var links = vehicle.getSingleList().getItems();
        click(((Row)links.get(1)).getOnClickDelegate());
        assertEquals("בדיקת בלמים", ((Row)((ListTemplate)latest().onGetTemplate()).getSingleList().getItems().get(0)).getTitle().toString());
        assertTrue(((Row)links.get(2)).getOnClickDelegate().isParkedOnly());
        assertTrue(((GridItem)items.get(3)).getOnClickDelegate().isParkedOnly());
        assertEquals(1, ((ListTemplate)screen(StationCarScreen.Page.JOURNAL).onGetTemplate()).getSingleList().getItems().size());
        CarDashboardPlugin.state(app).edit().putString("scope","other/car").commit();
        assertTrue(((ListTemplate)screen(StationCarScreen.Page.JOURNAL).onGetTemplate()).getSingleList().getItems().isEmpty());
    }

    @Test public void noPermissionMapOffersHistoryAndOnlyRetriesOnRequest() throws Exception {
        StationCarScreen map = screen(StationCarScreen.Page.MAP);
        var notice = (MessageTemplate)Bundleable.create(map.onGetTemplate()).get();
        assertTrue(notice.getMessage().toString().contains("מיקום מדויק"));
        click(notice.getActions().get(1).getOnClickDelegate());
        var history = (ListTemplate)latest().onGetTemplate();
        assertEquals("תחנת הבית", ((Row)history.getSingleList().getItems().get(1)).getTitle().toString());
        locate(map,32.09);
        var ready = (MessageTemplate)map.onGetTemplate();
        click(ready.getActions().get(0).getOnClickDelegate());
        var pins = (PlaceListMapTemplate)Bundleable.create(map.onGetTemplate()).get();
        assertFalse(pins.isCurrentLocationEnabled());
        assertEquals(1,pins.getItemList().getItems().size());
        click(((Row)pins.getItemList().getItems().get(0)).getOnClickDelegate());
        var detail = (PaneTemplate)Bundleable.create(latest().onGetTemplate()).get();
        assertEquals("תחנת הבית",detail.getTitle().toString());
        assertTrue(detail.getPane().getRows().get(1).getTexts().get(0).toString().contains("7.25"));
        assertEquals("ניווט לתחנה",detail.getPane().getActions().get(0).getTitle().toString());
    }

    @Test public void searchUsesNamesAndAddressesWhenGpsIsOff() throws Exception {
        var station = new CarStations.Station("2","מרכז העיר",31,34,"",false,"רחוב יפו, ירושלים","סונול");
        assertEquals(List.of(station), CarStations.search(List.of(station), List.of(), "סונול ירושלים", 6));
        assertTrue(CarStations.search(List.of(station), List.of(), "אילת", 6).isEmpty());
        var screen = screen(StationCarScreen.Page.SEARCH);
        var search = (SearchTemplate)Bundleable.create(screen.onGetTemplate()).get();
        var suggestion = (Row)search.getItemList().getItems().get(0);
        assertEquals("תחנת הבית", suggestion.getTitle().toString());
        assertEquals("מהיומן שלך", suggestion.getTexts().get(0).toString());
        search.getSearchCallbackDelegate().sendSearchTextChanged("הבית", new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        var results = ((SearchTemplate)screen.onGetTemplate()).getItemList().getItems();
        assertEquals(1, results.size());
        click(((Row)results.get(0)).getOnClickDelegate());
        assertEquals("תחנת הבית", ((PaneTemplate)latest().onGetTemplate()).getTitle().toString());
    }

    @Test public void explicitRetryAcceptsTheNextUsableFixWithoutAnotherTap() throws Exception {
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION);
        var manager = context.getSystemService(LocationManager.class);
        var gps = Shadows.shadowOf(manager);
        gps.setProviderEnabled(LocationManager.GPS_PROVIDER, true);
        var screen = screen(StationCarScreen.Page.MAP);
        var waiting = (MessageTemplate)Bundleable.create(screen.onGetTemplate()).get();
        for (Action action : waiting.getActions()) assertFalse(action.getOnClickDelegate().isParkedOnly());
        click(waiting.getActions().get(0).getOnClickDelegate());
        var pending = (MessageTemplate)screen.onGetTemplate();
        assertEquals(waiting.getMessage(), pending.getMessage());
        assertEquals("מחפש מיקום…", pending.getActions().get(0).getTitle().toString());
        Location point = new Location(LocationManager.GPS_PROVIDER);
        point.setLatitude(32.09);
        point.setLongitude(34.78);
        point.setAccuracy(8);
        point.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        gps.simulateLocation(point);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertTrue(screen.onGetTemplate() instanceof PlaceListMapTemplate);
    }

    @Test public void requestsLargeTilesOnlyOnHostsThatSupportThem() throws Exception {
        var legacy = (GridTemplate)screen(StationCarScreen.Page.HOME).onGetTemplate();
        assertEquals(GridTemplate.ITEM_SIZE_SMALL, legacy.getItemSize());
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 8));
        var large = (GridTemplate)Bundleable.create(screen(StationCarScreen.Page.HOME).onGetTemplate()).get();
        assertEquals(GridTemplate.ITEM_SIZE_LARGE, large.getItemSize());
        assertEquals(4, large.getSingleList().getItems().size());
    }

    @Test public void movingDoesNotReorderTheMapUntilTheHostRequestsRefresh() {
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 5));
        var screen = screen(StationCarScreen.Page.MAP);
        locate(screen, 32.09);
        var map = (PlaceListMapTemplate)screen.onGetTemplate();
        locate(screen, 30.00);
        assertEquals(1, ((PlaceListMapTemplate)screen.onGetTemplate()).getItemList().getItems().size());
        map.getOnContentRefreshDelegate().sendContentRefreshRequested(new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertTrue(screen.onGetTemplate() instanceof MessageTemplate);
    }

    @Test public void mapDoesNotSendAnUnboundedNumberOfPinsOrRequireTheHostsFusedProvider() throws Exception {
        var matches = new java.util.ArrayList<CarStations.Match>();
        for (int i=0;i<1100;i++) matches.add(new CarStations.Match(new CarStations.Station(""+i,
                "תחנה "+i,32,34,"",false),i));
        var pins = (PlaceListMapTemplate)Bundleable.create(CarStationMap.build(matches, Integer.MAX_VALUE, true, station -> {})).get();
        assertEquals(12, pins.getItemList().getItems().size());
        assertFalse(pins.isCurrentLocationEnabled());
    }
}
