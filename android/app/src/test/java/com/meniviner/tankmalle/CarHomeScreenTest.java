package com.meniviner.tankmalle;

import android.Manifest;
import android.app.Application;
import android.content.Intent;
import android.location.Location;
import android.os.Looper;
import android.os.SystemClock;
import androidx.car.app.*;
import androidx.car.app.model.*;
import androidx.car.app.serialization.Bundleable;
import androidx.car.app.testing.TestCarContext;
import androidx.car.app.testing.TestScreenManager;
import java.util.*;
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
import static com.meniviner.tankmalle.StationCarScreen.Page;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, qualifiers = "en")
@androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
public class CarHomeScreenTest {
    private Application app;
    private TestCarContext context;
    private StationSession session;
    private final CarStations.Station priced = new CarStations.Station("2594","Harbor",32.09,34.78,"",false,
            "Main street","Sonol");
    private final CarStations.Station visited = new CarStations.Station("2254","Bay",32.1,34.78,"",false,
            "Main road","Sonol");
    private final CarStations.Station other = new CarStations.Station("3","Bridge",32.00,34.78,"",false,
            "Main road","Ten");

    @Before public void createHost() throws Exception {
        app = RuntimeEnvironment.getApplication();
        context = TestCarContext.createCarContext(app);
        api(9);
        var data = new JSONObject().put("schemaVersion",2).put("scope","owner/car")
                .put("binding",1).put("generation",1).put("asOf",System.currentTimeMillis())
                .put("stations",new JSONArray()
                        .put(new JSONObject().put("id","2254"))
                        .put(new JSONObject().put("id","2594").put("lastPricePerLiter",7.5).put("lastPriceDate","2024-05-31")));
        CarDashboardPlugin.state(app).edit().putString("owner","owner").putString("scope","owner/car")
                .putLong("carBinding",1L).putLong("carGeneration",1L).putString("dashboard",data.toString()).commit();
        session = new StationSession();
        session.catalog = List.of(other,visited,priced);
    }
    private void api(int api) { context.updateHandshakeInfo(new HandshakeInfo("test.host",api)); }
    private StationCarScreen screen(Page page) { return new StationCarScreen(context,page,session); }
    private void locate() {
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION);
        Location fix = new Location("gps");
        fix.setLatitude(32.09);
        fix.setLongitude(34.78);
        fix.setAccuracy(8);
        fix.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        session.fix = fix;
    }
    private static void click(OnClickDelegate action) {
        action.sendClick(new OnDoneCallback() {});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    @SuppressWarnings("unchecked")
    private static <T extends Item> List<T> sectionItems(Section<T> section) {
        var items=new java.util.ArrayList<T>();
        var failure=new java.util.concurrent.atomic.AtomicReference<String>();
        int size=section.getItemsDelegate().getSize();
        if(size==0) return items;
        section.getItemsDelegate().requestItemRange(0,size-1,new OnDoneCallback() {
            @Override public void onSuccess(Bundleable response) {
                try { items.addAll((List<T>)response.get()); }
                catch(Exception error) { throw new AssertionError(error); }
            }
            @Override public void onFailure(Bundleable response) {
                try { failure.set(String.valueOf(response.get())); }
                catch(Exception error) { failure.set(error.toString()); }
            }
        });
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertNull("Host refused to load section items",failure.get());
        assertEquals(size,items.size());
        return items;
    }

    private static List<Row> rows(SectionedItemTemplate template) {
        var sections = template.getSections();
        return sectionItems((RowSection)sections.get(sections.size()-1));
    }
    @Test public void listSearchDetailAndHostMapRoundTripOnAllApis() throws Exception {
        locate();
        for (int level=1;level<=9;level++) {
            api(level);
            Template root = (Template)Bundleable.create(screen(Page.LIST).onGetTemplate()).get();
            if (level < 8) {
                var row = (Row)((ListTemplate)root).getSingleList().getItems().get(0);
                assertEquals("Search stations",row.getTitle().toString());
            } else {
                var modern = (SectionedItemTemplate)root;
                assertNotNull(modern.getHeader());
                assertNull(modern.getSearchHeader());
                assertEquals(level == 9 && CarProfile.rangeEnabled() ? 2 : 1,modern.getSections().size());
                assertEquals("Search stations",rows(modern).get(0).getTitle().toString());
                assertEquals(SectionedItemTemplate.SCROLL_STATE_PRESERVE_INDEX,modern.getScrollStatePersistenceStrategy());
            }
            Template search = (Template)Bundleable.create(screen(Page.SEARCH).onGetTemplate()).get();
            if (level < 9) assertFalse(((SearchTemplate)search).isShowKeyboardByDefault());
            else {
                var modern = (SectionedItemTemplate)search;
                assertNull(modern.getHeader());
                assertFalse(modern.getSearchHeader().isShowKeyboardByDefault());
            }
            session.selection = priced.key();
            var detail = (PaneTemplate)Bundleable.create(screen(Page.DETAIL).onGetTemplate()).get();
            assertEquals("Navigate",detail.getPane().getActions().get(0).getTitle().toString());
            var map = (PlaceListMapTemplate)Bundleable.create(screen(Page.MAP).onGetTemplate()).get();
            assertFalse(map.isCurrentLocationEnabled());
            assertEquals(level >= 5,map.getOnContentRefreshDelegate() != null);
        }
    }
    @Test public void filteringPrecedesTruncationAndSearchIgnoresCaseAndWordOrder() {
        var list = new ArrayList<CarStations.Station>();
        for (int i=0;i<100;i++) list.add(new CarStations.Station("x"+i,"Sonol Main",31,35,"",false));
        list.addAll(session.catalog);
        var visits = List.of(new CarStations.Station("2254","Fake",1,1,"7.5",true),
                new CarStations.Station("2594","Fake",1,1,"",true,"","",7.5,"2024-05-31"));
        for (boolean map : List.of(true,false)) {
            var all = CarStations.results(list,visits,"  main   SONOL ",CarStations.Filter.ALL,null,null,2,map);
            assertEquals(102,all.total());
            assertEquals(2,all.rows().size());
            var known = CarStations.results(list,visits,"Sonol Main",CarStations.Filter.VISITED,null,null,1,map);
            assertEquals(2,known.total());
            var result = CarStations.results(list,visits,"Sonol Main",CarStations.Filter.PRICED,null,null,1,map);
            assertEquals(1,result.total());
            assertEquals("Harbor",result.rows().get(0).station().name());
            assertTrue(Double.isNaN(result.rows().get(0).meters()));
        }
    }
    @Test public void searchSharesChipsQuerySelectionAndMapThenClearsWithoutPushingAnotherRoot() throws Exception {
        if (!CarProfile.rangeEnabled()) return;
        locate();
        context.getLifecycleOwner().getRegistry().setCurrentState(androidx.lifecycle.Lifecycle.State.RESUMED);
        var stack = context.getCarService(TestScreenManager.class);
        var root = screen(Page.LIST);
        stack.push(root);
        var home = (SectionedItemTemplate)root.onGetTemplate();
        click(sectionItems((ChipSection)home.getSections().get(0)).get(2).getOnClickDelegate());
        click(rows(home).get(0).getOnClickDelegate());
        var search = stack.getTop();
        var template = (SectionedItemTemplate)search.onGetTemplate();
        template.getSearchHeader().getSearchCallbackDelegate().sendSearchTextChanged("main",new OnDoneCallback(){});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        var results = rows((SectionedItemTemplate)search.onGetTemplate());
        assertEquals(2,results.size());
        assertEquals("Clear filters",results.get(0).getTitle().toString());
        assertEquals("Harbor",results.get(1).getTitle().toString());
        click(results.get(1).getOnClickDelegate());
        assertTrue(stack.getTop().onGetTemplate() instanceof PaneTemplate);
        assertEquals(3,stack.getStackSize());
        stack.pop();
        assertSame(search,stack.getTop());
        var back = (SectionedItemTemplate)search.onGetTemplate();
        assertEquals("main",back.getSearchHeader().getInitialSearchText());
        assertTrue(rows(back).get(1).getTexts().get(1).toString().contains("Selected"));
        stack.pop();
        assertSame(root,stack.getTop());
        var map = (PlaceListMapTemplate)screen(Page.MAP).onGetTemplate();
        assertEquals(1,map.getItemList().getItems().size());
        assertEquals("Harbor",((Row)map.getItemList().getItems().get(0)).getTitle().toString());
        click(rows((SectionedItemTemplate)root.onGetTemplate()).get(1).getOnClickDelegate());
        assertEquals(CarStations.Filter.ALL,session.filter);
        assertEquals("",session.query);
        assertEquals(1,stack.getStackSize());
    }
    @Test public void explicitRefreshReordersPinsWithoutOverwritingSearch() {
        locate();
        session.query = "main";
        var screen = screen(Page.MAP);
        var map = (PlaceListMapTemplate)screen.onGetTemplate();
        assertEquals("Harbor",((Row)map.getItemList().getItems().get(0)).getTitle().toString());
        session.fix = new Location(session.fix);
        session.fix.setLatitude(32.00);
        var unchanged = (PlaceListMapTemplate)screen.onGetTemplate();
        assertEquals("Harbor",((Row)unchanged.getItemList().getItems().get(0)).getTitle().toString());
        map.getOnContentRefreshDelegate().sendContentRefreshRequested(new OnDoneCallback(){});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        var updated = (PlaceListMapTemplate)screen.onGetTemplate();
        assertEquals("Bridge",((Row)updated.getItemList().getItems().get(0)).getTitle().toString());
        assertEquals("main",session.query);
    }
    @Test public void deniedStaleInaccurateAndFutureFixLeaveListAndRetry() {
        var map = screen(Page.MAP);
        assertTrue(map.onGetTemplate() instanceof MessageTemplate);
        session.query = "Main";
        locate();
        assertTrue(map.onGetTemplate() instanceof PlaceListMapTemplate);
        session.fix.setAccuracy(101);
        assertFalse(session.located(true));
        locate();
        session.fix.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos() + 10_000_000_000L);
        assertFalse(session.located(true));
        locate();
        session.fix.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos() - 121_000_000_000L);
        var failed = (MessageTemplate)map.onGetTemplate();
        assertEquals("Station list",failed.getActions().get(0).getTitle().toString());
        assertEquals("Retry",failed.getActions().get(1).getTitle().toString());
        assertEquals("Main",session.query);
        var list = rows((SectionedItemTemplate)screen(Page.LIST).onGetTemplate());
        assertTrue(list.stream().anyMatch(row -> row.getTitle().toString().equals("Bay")
                || row.getTitle().toString().equals("Bridge") || row.getTitle().toString().equals("Harbor")));
        assertFalse(list.toString().contains("straight line"));
    }
    @Test public void apiNineVolumeChoicesAndDatedPriceUseFullPrecision() {
        if (CarProfile.rangeEnabled()) {
            session.selection = "2594";
            var compare = screen(Page.COMPARE);
            var first = (SectionedItemTemplate)compare.onGetTemplate();
            assertTrue(rows(first).get(0).getTexts().get(1).toString().contains("300\u202f₪"));
            var choices = sectionItems((ChipSection)first.getSections().get(0));
            assertEquals(4,choices.size());
            for (int i=0;i<4;i++) {
                click(choices.get(i).getOnClickDelegate());
                var row = rows((SectionedItemTemplate)compare.onGetTemplate()).get(0);
                assertTrue(row.getTexts().get(1).toString().contains((150+i*75)+"\u202f₪"));
            }
        }
        for (String bad : List.of("2024-02-30","31.05","2099-12-31","","2024-5-31")) {
            var station = new CarStations.Station("A","Test",31,35,"7.5",true,"","",7.50,bad);
            assertEquals("",StationCarScreen.recordedEstimate(station,40));
        }
        var station = new CarStations.Station("A","Test",31,35,"",true,"","",7.513,"2024-05-31");
        assertEquals("301\u202f₪",StationCarScreen.recordedEstimate(station,40));
        assertEquals("",StationCarScreen.recordedEstimate(station,25));
        assertEquals("",StationCarScreen.recordedEstimate(other,40));
    }
    @Test public void scopeChangeDropsPrivateStateAndOldCallbacks() throws Exception {
        if (!CarSnapshot.acceptsPrivate()) return;
        session.query = "Harbor";
        session.selection = "2594";
        session.filter = CarStations.Filter.PRICED;
        var detail = screen(Page.DETAIL);
        var stale = (PaneTemplate)detail.onGetTemplate();
        CarDashboardPlugin.state(app).edit().remove("scope").commit();
        click(stale.getPane().getActions().get(0).getOnClickDelegate());
        assertTrue(context.getStartCarAppIntents().isEmpty());
        assertTrue(detail.onGetTemplate() instanceof MessageTemplate);
        assertNull(session.selection);
        assertTrue(session.history.isEmpty());
        assertEquals("",session.query);
        assertEquals(CarStations.Filter.ALL,session.filter);
        assertEquals(3,session.results(false,3,false).total());
    }
    @Test public void noUnverifiedCoordinatesOrEstimatedPricesWhenCatalogFails() throws Exception {
        var bogus = new JSONObject().put("id","unrelated").put("lat",31).put("lng",35)
                .put("paid","7.50").put("estimate","40 L · 300 ₪").put("name","Fake");
        var visits = CarStations.history(new JSONArray().put(bogus));
        assertFalse(visits.get(0).located());
        assertFalse(visits.get(0).priced());
        assertNull(CarStations.find(session.catalog,visits,"unrelated"));
        session.loaded(new CarStations.Catalog(List.of(),true));
        assertEquals(3,session.catalog.size());
        assertTrue(session.failed);
        var rows = rows((SectionedItemTemplate)screen(Page.LIST).onGetTemplate());
        assertEquals("Retry",rows.get(1).getTitle().toString());
        var partial = CarStations.parseCatalog(new JSONArray().put(JSONObject.NULL)
                .put(new JSONObject().put("i","A").put("n","Unlocated")));
        assertTrue(partial.partial());
        assertEquals(1,partial.stations().size());
        session.catalog = partial.stations();
        session.selection = "A";
        assertNull(StationCarScreen.navigation(session.catalog.get(0)));
        assertTrue(((PaneTemplate)screen(Page.DETAIL).onGetTemplate()).getPane().getActions().isEmpty());
    }
    @Test public void hostNavigationIsExplicitAndHasNoPreferredApp() {
        session.selection = priced.key();
        var pane = (PaneTemplate)screen(Page.DETAIL).onGetTemplate();
        click(pane.getPane().getActions().get(0).getOnClickDelegate());
        Intent intent = context.getStartCarAppIntents().get(0);
        assertEquals(CarContext.ACTION_NAVIGATE,intent.getAction());
        assertEquals("geo:32.09,34.78",intent.getDataString());
        assertNull(intent.getPackage());
        assertNull(intent.getComponent());
    }

    @Test public void missingNavigationHandlerStaysOnDetailsAndExplainsFailure() {
        session.selection = priced.key();
        var detail = screen(Page.DETAIL);
        detail.onGetTemplate();
        detail.navigate(session.epoch(),session.selection,intent -> { throw new android.content.ActivityNotFoundException(); });
        var again = (PaneTemplate)detail.onGetTemplate();
        assertEquals("Harbor",again.getTitle().toString());
        assertEquals("No navigation app available",again.getPane().getRows().get(0).getTexts().get(1).toString());
        assertTrue(context.getStartCarAppIntents().isEmpty());
    }

    @Test @Config(qualifiers="iw-rIL-night") public void hebrewNightRemainsReadableWithIsolatedUnits() {
        locate();
        var home = (SectionedItemTemplate)screen(Page.LIST).onGetTemplate();
        assertEquals("חיפוש תחנה",rows(home).get(0).getTitle().toString());
        String distance = CarStationMap.distance(context,1500);
        assertTrue(distance.contains("\u20661.5 ק״מ\u2069"));
        assertTrue(distance.contains("בקו אווירי"));
    }

    @Test public void offlinePublicRegisterSuppliesRealStationEvenWhenSignedOut() throws Exception {
        CarDashboardPlugin.state(app).edit().clear().commit();
        var catalog = CarStations.catalog(app);
        assertFalse(catalog.partial());
        assertTrue(catalog.stations().size() > 1000);
        session.catalog = catalog.stations();
        session.query = "אילת";
        api(1);
        var search = (SearchTemplate)screen(Page.SEARCH).onGetTemplate();
        assertFalse(search.isShowKeyboardByDefault());
        assertTrue(search.getItemList().getItems().size() > 1);
        var row = (Row)search.getItemList().getItems().get(1);
        assertNotNull(row.getOnClickDelegate());
        if (!CarSnapshot.fictional()) assertTrue(session.history.isEmpty());
    }

    @Test public void legacyFilterMenuFeedsSearchAndPreservesScopeDuringReentry() {
        if (!CarProfile.rangeEnabled()) return;
        api(5);
        var filter = (ListTemplate)screen(Page.FILTER).onGetTemplate();
        click(((Row)filter.getSingleList().getItems().get(2)).getOnClickDelegate());
        var search = screen(Page.SEARCH);
        var template = (SearchTemplate)search.onGetTemplate();
        template.getSearchCallbackDelegate().sendSearchTextChanged("Sonol",new OnDoneCallback(){});
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        search.hostResumed();
        var updated = (SearchTemplate)search.onGetTemplate();
        assertEquals("Sonol",updated.getInitialSearchText());
        assertEquals(2,updated.getItemList().getItems().size());
        assertEquals("Harbor",((Row)updated.getItemList().getItems().get(1)).getTitle().toString());
    }

    @Test public void distributionProfileOnlyExposesPublicPoi() {
        if (CarProfile.rangeEnabled()) return;
        var root = (SectionedItemTemplate)screen(Page.LIST).onGetTemplate();
        assertEquals(1,root.getSections().size());
        var items = rows(root);
        assertEquals("Search stations",items.get(0).getTitle().toString());
        assertEquals("Station map",items.get(1).getTitle().toString());
        assertTrue(session.history.isEmpty());
        session.selection = priced.key();
        var pane = ((PaneTemplate)screen(Page.DETAIL).onGetTemplate()).getPane();
        assertEquals(1,pane.getRows().size());
        assertEquals(1,pane.getActions().size());
    }
}
