package com.meniviner.tankmalle;

import android.Manifest;
import android.app.Application;
import android.location.Location;
import android.location.LocationManager;
import android.os.Looper;
import android.os.SystemClock;
import androidx.car.app.HandshakeInfo;
import androidx.car.app.hardware.common.CarValue;
import androidx.car.app.OnDoneCallback;
import androidx.car.app.model.*;
import androidx.car.app.serialization.Bundleable;
import androidx.car.app.testing.ScreenController;
import androidx.car.app.testing.TestCarContext;
import androidx.car.app.testing.TestScreenManager;
import androidx.lifecycle.Lifecycle;
import java.time.Duration;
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
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class CarHomeScreenTest {
    Application app;
    TestCarContext context;
    JSONObject data;

    @Before public void createHost() throws Exception {
        ReflectionHelpers.setStaticField(StationCarScreen.class,"catalog",List.of(
                new CarStations.Station("1","תחנת הבית",32.09,34.78,"",false)));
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
        fix.setSpeed(0);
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
        assertEquals(6, items.size());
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

    @Test public void homeOffersStationSearchDirectlyAndRequestsTheParkedKeyboard() throws Exception {
        var home = (GridTemplate) Bundleable.create(screen(StationCarScreen.Page.HOME).onGetTemplate()).get();
        var action = home.getActionStrip().getActions().get(0);
        assertEquals("חיפוש תחנה", action.getTitle().toString());
        assertNotNull(action.getIcon());
        assertFalse(action.getOnClickDelegate().isParkedOnly());
        click(action.getOnClickDelegate());
        var search = (SearchTemplate) Bundleable.create(latest().onGetTemplate()).get();
        assertTrue(search.isShowKeyboardByDefault());
    }

    @Test public void activeSearchKeepsTheQueryAndOnlyRefreshesForSearchData() throws Exception {
        List<CarStations.Station> previous = ReflectionHelpers.getStaticField(StationCarScreen.class, "catalog");
        ReflectionHelpers.setStaticField(StationCarScreen.class, "catalog", previous);
        var search = screen(StationCarScreen.Page.SEARCH);
        var controller = new ScreenController(search);
        var main = Shadows.shadowOf(Looper.getMainLooper());
        var gps = Shadows.shadowOf(context.getSystemService(LocationManager.class));
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION);
        gps.setProviderEnabled(LocationManager.GPS_PROVIDER, true);
        try {
            controller.moveToState(Lifecycle.State.RESUMED);
            var first = (SearchTemplate) search.onGetTemplate();
            first.getSearchCallbackDelegate().sendSearchTextChanged("הבית", new OnDoneCallback() {});
            main.idle();
            assertFalse(controller.getTemplatesReturned().isEmpty());
            controller.reset();
            Location point = new Location(LocationManager.GPS_PROVIDER);
            point.setLatitude(32.1);
            point.setLongitude(34.8);
            point.setAccuracy(8);
            point.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
            gps.simulateLocation(point);
            CarDashboardPlugin.state(app).edit().putString("dashboard", data.put("name", "שם חדש").toString()).commit();
            main.idleFor(Duration.ofSeconds(65));
            assertTrue("Irrelevant updates interrupted the search", controller.getTemplatesReturned().isEmpty());

            data.getJSONArray("stations").getJSONObject(0).put("name", "תחנת הבית החדשה");
            CarDashboardPlugin.state(app).edit().putString("dashboard", data.toString()).commit();
            main.idle();
            var updates = controller.getTemplatesReturned();
            assertEquals(1, updates.size());
            var refreshed = (SearchTemplate) updates.get(0);
            assertEquals("הבית", refreshed.getInitialSearchText());
            assertEquals("תחנת הבית", ((Row)refreshed.getItemList().getItems().get(0)).getTitle().toString());

            CarDashboardPlugin.state(app).edit().remove("scope").commit();
            main.idle();
            var afterLogout = controller.getTemplatesReturned();
            var publicRow=(Row)((SearchTemplate)afterLogout.get(afterLogout.size()-1)).getItemList().getItems().get(0);
            assertEquals("תחנת הבית",publicRow.getTitle().toString());
            assertTrue(publicRow.getTexts().isEmpty());
        } finally {
            controller.moveToState(Lifecycle.State.DESTROYED);
            ReflectionHelpers.setStaticField(StationCarScreen.class, "catalog", previous);
        }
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

    @Test public void relaunchAndWindowChangeKeepTheCurrentTabAndStack() {
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 8));
        var session = new StationCarService.CarSession();
        session.setCarContextInternal(context);
        var intent = new android.content.Intent(android.content.Intent.ACTION_MAIN);
        var root = session.onCreateScreen(intent);
        var stack = context.getCarService(androidx.car.app.ScreenManager.class);
        stack.push(root);
        var tabs = (TabTemplate) root.onGetTemplate();
        tabs.getTabCallbackDelegate().sendTabSelected("QUICK", new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        session.onNewIntent(intent);
        var configuration = new android.content.res.Configuration();
        configuration.screenWidthDp = 960;
        configuration.screenHeightDp = 540;
        session.onCarConfigurationChanged(configuration);
        assertSame(root, stack.getTop());
        assertEquals("QUICK", ((TabTemplate)root.onGetTemplate()).getActiveTabContentId());
        var search = screen(StationCarScreen.Page.SEARCH);
        stack.push(search);
        session.onNewIntent(intent);
        assertSame(search, stack.getTop());
    }

    @Test public void stationComparisonKeepsSelectedPriceAndHasADrillDown() throws Exception {
        ReflectionHelpers.setStaticField(StationCarScreen.class,"catalog",List.of(
                new CarStations.Station("1","תחנת הבית",32.09,34.78,"",false),
                new CarStations.Station("2","תחנה נוספת",32.1,34.8,"",false)));
        data.getJSONArray("stations").put(new JSONObject().put("id", "2").put("lat", 32.1).put("lng", 34.8)
                .put("name", "תחנה נוספת").put("paid", "7.15").put("estimate", "40 ליטר · 286"));
        CarDashboardPlugin.state(app).edit().putString("dashboard",data.toString()).commit();
        var stations = (ListTemplate)screen(StationCarScreen.Page.STATIONS).onGetTemplate();
        click(((Row)stations.getSingleList().getItems().get(1)).getOnClickDelegate());
        var details = (PaneTemplate)Bundleable.create(latest().onGetTemplate()).get();
        click(details.getPane().getActions().get(0).getOnClickDelegate());
        var navigation=context.getStartCarAppIntents().get(0);
        assertEquals(androidx.car.app.CarContext.ACTION_NAVIGATE,navigation.getAction());
        assertEquals("geo:32.09,34.78?q="+android.net.Uri.encode("תחנת הבית"),navigation.getDataString());
        var action = details.getPane().getActions().get(1).getOnClickDelegate();
        assertTrue(action.isParkedOnly());
        click(action);
        var comparison = (ListTemplate)Bundleable.create(latest().onGetTemplate()).get();
        var rows = comparison.getSingleList().getItems();
        assertTrue(((Row)rows.get(0)).getTitle().toString().contains("תחנת הבית"));
        assertTrue(((Row)rows.get(1)).getTexts().get(1).toString().contains("286"));
        click(((Row)rows.get(1)).getOnClickDelegate());
        assertEquals("תחנה נוספת", ((PaneTemplate)latest().onGetTemplate()).getTitle().toString());
    }

    @Test public void usesCompactTilesOnShortDisplaysAndOlderHosts() throws Exception {
        var legacy = (GridTemplate)screen(StationCarScreen.Page.HOME).onGetTemplate();
        assertEquals(GridTemplate.ITEM_SIZE_SMALL, legacy.getItemSize());
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 8));
        var home = screen(StationCarScreen.Page.HOME);
        var configuration = new android.content.res.Configuration();
        configuration.screenWidthDp = 900;
        configuration.screenHeightDp = 550;
        home.setWindow(configuration);
        var tabs = (TabTemplate)Bundleable.create(home.onGetTemplate()).get();
        assertEquals(4, tabs.getTabs().size());
        var large = (GridSection)((SectionedItemTemplate)tabs.getTabContents().getTemplate()).getSections().get(0);
        assertEquals(GridSection.ITEM_SIZE_MEDIUM, large.getItemSize());
        assertTrue(large.getItemsDelegate().getSize() >= 4);
        tabs.getTabCallbackDelegate().sendTabSelected("INSIGHTS", new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        configuration.screenWidthDp = 712;
        configuration.screenHeightDp = 380;
        home.setWindow(configuration);
        home.hostResumed();
        var compact = (TabTemplate)Bundleable.create(home.onGetTemplate()).get();
        assertEquals("INSIGHTS", compact.getActiveTabContentId());
        var sections = ((SectionedItemTemplate)compact.getTabContents().getTemplate()).getSections();
        assertEquals(GridSection.ITEM_SIZE_SMALL, ((GridSection)sections.get(0)).getItemSize());
        assertTrue(sections.get(1) instanceof RowSection);
    }

    @androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
    @Test public void brandCardsAndNightPaletteAreAvailableOnNarrowProtocolNineHosts() throws Exception {
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 9));
        var home = screen(StationCarScreen.Page.HOME);
        var window = new android.content.res.Configuration();
        window.screenWidthDp = 920;
        window.screenHeightDp = 520;
        home.setWindow(window);
        var tabs = (TabTemplate) Bundleable.create(home.onGetTemplate()).get();
        assertNotNull(tabs.getStyle().getSelectedBackgroundColor());
        var cards = (SectionedItemTemplate) tabs.getTabContents().getTemplate();
        assertTrue(cards.getSections().get(0) instanceof BannerSection);
        assertTrue(cards.getSections().get(1) instanceof CondensedSection);
        window.screenWidthDp = 400;
        home.setWindow(window);
        window.screenHeightDp = 320;
        home.setWindow(window);
        var narrow = (TabTemplate) Bundleable.create(home.onGetTemplate()).get();
        assertTrue(narrow.getTabContents().getTemplate() instanceof SectionedItemTemplate);
        assertEquals("HOME", narrow.getActiveTabContentId());
    }

    @Test public void modernHostOpensStationToolsBriefAndScopedReceipt() throws Exception {
        context.updateHandshakeInfo(new HandshakeInfo("test.host", 6));
        var rows = new JSONArray().put(new JSONObject().put("title", "מד המרחק").put("body", "43,800 ק״מ"));
        data.getJSONArray("receipts").getJSONObject(0).put("id", "receipt").put("stationKey", "1").put("rows", rows);
        data.put("briefs", new JSONObject().put("consumption", new JSONObject().put("title","צריכה ממוצעת")
                .put("value", "14.1 ק״מ לליטר").put("rows", rows)));
        CarDashboardPlugin.state(app).edit().putString("dashboard",data.toString()).commit();
        var home = screen(StationCarScreen.Page.HOME);
        locate(home,32.09);
        for (String id : List.of("STATIONS", "INSIGHTS", "QUICK", "HOME")) {
            TabTemplate host = (TabTemplate)home.onGetTemplate();
            host.getTabCallbackDelegate().sendTabSelected(id, new OnDoneCallback() {});
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            var tabs = (TabTemplate)home.onGetTemplate();
            assertEquals(id, tabs.getActiveTabContentId());
            var content = tabs.getTabContents().getTemplate();
            if (id.equals("STATIONS")) {
                assertTrue(((ListTemplate)content).getSingleList().getItems().size() >= 3);
                continue;
            }
            var items = ((ListTemplate)content).getSingleList().getItems();
            if (id.equals("INSIGHTS")) {
                click(((Row)items.get(0)).getOnClickDelegate());
                var pane = ((PaneTemplate)Bundleable.create(latest().onGetTemplate()).get()).getPane();
                assertNotNull(pane.getImage());
                assertEquals("14.1 ק״מ לליטר", pane.getRows().get(0).getTitle().toString());
            }
            if (id.equals("QUICK")) {
                assertTrue(((Row)items.get(0)).getOnClickDelegate().isParkedOnly());
            }
            if (id.equals("HOME")) {
                click(((Row)items.get(1)).getOnClickDelegate());
                var entry = (Row)((ListTemplate)latest().onGetTemplate()).getSingleList().getItems().get(0);
                assertTrue(entry.getOnClickDelegate().isParkedOnly());
                click(entry.getOnClickDelegate());
                var receipt = latest();
                var pane = ((PaneTemplate)Bundleable.create(receipt.onGetTemplate()).get()).getPane();
                assertEquals("43,800 ק״מ", pane.getRows().get(0).getTexts().get(0).toString());
                assertEquals("פרטי התחנה", pane.getActions().get(0).getTitle().toString());
                CarDashboardPlugin.state(app).edit().putString("scope","different").commit();
                assertTrue(receipt.onGetTemplate() instanceof MessageTemplate);
            }
        }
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

    @Test public void pumpOffersParkedDraftOnlyWhileLocationStillMatches() throws Exception {
        context.updateHandshakeInfo(new HandshakeInfo("test.host",9));
        List<CarStations.Station> previous=ReflectionHelpers.getStaticField(StationCarScreen.class,"catalog");
        try {
            ReflectionHelpers.setStaticField(StationCarScreen.class,"catalog",List.of(
                    new CarStations.Station("1","תחנת הבית",32.09,34.78,"",false)));
            var home=screen(StationCarScreen.Page.HOME);
            locate(home,32.09);
            var content=(SectionedItemTemplate)((TabTemplate)home.onGetTemplate()).getTabContents().getTemplate();
            var banner=(BannerSection)content.getSections().get(0);
            var items=new java.util.ArrayList<Banner>();
            banner.getItemsDelegate().requestItemRange(0,0,new OnDoneCallback(){
                @Override public void onSuccess(Bundleable response) {
                    try { items.add((Banner)((List<?>)response.get()).get(0)); }
                    catch(Exception e) { throw new AssertionError(e); }
                }
            });
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            var save=items.get(0).getTrailingElements().get(0).getAction().getOnClickDelegate();
            assertTrue(save.isParkedOnly());
            locate(home,32.29);
            click(save);
            assertEquals(0,ParkedStops.list(app,"sample/car").length());
            locate(home,32.09);
            click(save);
            assertEquals("fillup",ParkedStops.list(app,"sample/car").getJSONObject(0).getString("kind"));
        } finally {
            ReflectionHelpers.setStaticField(StationCarScreen.class,"catalog",previous);
        }
    }

    @Test public void unknownHistoryCannotCreatePoiOrSupplyItsOwnCoordinates() {
        var fake=new CarStations.Station("unknown","Fake",32,34,"",true);
        assertTrue(CarStations.rank(List.of(),List.of(fake),32d,34d).isEmpty());
        assertTrue(CarStations.search(List.of(),List.of(fake),"Fake",5).isEmpty());
        assertNull(CarStations.find(List.of(),List.of(fake),"unknown"));
    }

    @Test public void pricesNeverComeFromTextOrCalendar() throws Exception {
        for(String space:List.of("\u202f","\u00a0")) {
            var json=new JSONObject().put("id","1").put("paid","7.88"+space+"₪ · 7 בדצמ׳")
                    .put("lastPriceDate","7 בדצמ׳");
            var entries=new JSONArray().put(json);
            for(Double n:new Double[]{null,0d,7.52d}) {
                json.put("lastPricePerLiter",n==null ? JSONObject.NULL : n);
                var station=CarStations.history(entries).get(0);
                assertEquals(n,station.lastPricePerLiter());
                assertEquals(n==null ? "3" : n==0 ? "0.00₪*" : "7.52₪*",FuelMapSurface.pinLabel(station,3));
                if(n!=null) assertEquals("7 בדצמ׳",station.lastPriceDate());
            }
        }
    }

    @Test public void speedAndSessionGuardRefueling() throws Exception {
        Location loc=new Location("gps");
        assertFalse(StationCarScreen.stoppedForFuel(data,loc));
        loc.setSpeed(2.01f);
        assertFalse(StationCarScreen.stoppedForFuel(data,loc));
        loc.setSpeed(2);
        assertTrue(StationCarScreen.stoppedForFuel(data,loc));
        assertFalse(StationCarScreen.stoppedForFuel(data.put("electric",true),loc));
        var gate=new StationCarService.AlertGate();
        assertTrue(gate.claim(50));
        assertFalse(gate.claim(600049));
        assertTrue(gate.claim(600050));
    }

    @Test public void telemetryCountsInsertionsAndMigratesFlags() throws Exception {
        var prefs=CarDashboardPlugin.state(app);
        prefs.edit().putString("dashboard",data.put("metrics",true).toString()).putBoolean("quickShown",true).commit();
        CarDashboardPlugin.record(app,"quickShown");
        CarDashboardPlugin.record(app,"quickShown");
        assertEquals(3,CarDashboardPlugin.pending(prefs,"quickShown"));
        var station=new CarStations.Station("1","A",32,34,"",false);
        for(long now:new long[]{1000,1001,11000}) assertTrue(ParkedStops.mark(app,"sample/car","fillup",station,null,now));
        assertEquals(2,CarDashboardPlugin.pending(prefs,"draftSaved"));
        var events=new com.getcapacitor.JSObject();
        CarDashboardPlugin.drainEvents(prefs,data,events);
        assertEquals(3,events.getInt("quickShown"));
        assertEquals(2,events.getInt("draftSaved"));
        CarDashboardPlugin.drainEvents(prefs,data,events);
        assertEquals(0,events.getInt("quickShown"));
        assertEquals(0,events.getInt("draftSaved"));
    }

    @Test public void partialSensorDataRetainsFuelAndUsesJournalRange() {
        var readings=new CarReadings();
        var fuel=new CarValue<Float>(48f,1,CarValue.STATUS_SUCCESS);
        for(int status:new int[]{CarValue.STATUS_SUCCESS,CarValue.STATUS_UNIMPLEMENTED}) {
            var range=new CarValue<Float>(status==CarValue.STATUS_SUCCESS ? 0f : null,1,status);
            readings.updateEnergy(new androidx.car.app.hardware.info.EnergyLevel.Builder()
                    .setFuelPercent(fuel).setRangeRemainingMeters(range).build());
            assertEquals(Float.valueOf(48),readings.fuel);
            assertNull(readings.rangeMeters);
        }
    }

    @Test public void failedTilesChooseHostMapOrStationList() {
        context.updateHandshakeInfo(new HandshakeInfo("host",9));
        for(boolean located:new boolean[]{true,false}) {
            var screen=screen(StationCarScreen.Page.MAP);
            if(located) locate(screen,32.09);
            assertTrue(screen.onGetTemplate() instanceof androidx.car.app.navigation.model.MapWithContentTemplate);
            FuelMapSurface surface=ReflectionHelpers.getField(screen,"surface");
            surface.tileEvent(org.maplibre.android.tile.TileOperation.Error);
            var result=screen.onGetTemplate();
            if(located) assertTrue(result instanceof PlaceListMapTemplate);
            else {
                click(((MessageTemplate)result).getActions().get(0).getOnClickDelegate());
                assertTrue(latest().onGetTemplate() instanceof ListTemplate);
            }
        }
    }
}
