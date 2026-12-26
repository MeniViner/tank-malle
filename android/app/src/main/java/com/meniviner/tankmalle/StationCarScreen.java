package com.meniviner.tankmalle;

import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.net.Uri;
import android.os.*;
import androidx.annotation.NonNull;
import androidx.car.app.*;
import androidx.car.app.constraints.ConstraintManager;
import androidx.car.app.model.*;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.*;
import java.util.*;
import java.util.function.Consumer;
import java.util.function.IntConsumer;
import static com.meniviner.tankmalle.CarStationMap.isolate;

@androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
final class StationCarScreen extends Screen implements DefaultLifecycleObserver, LocationListener {
    enum Page { LIST, SEARCH, MAP, DETAIL, COMPARE, FILTER }
    private static final int[] FILTERS = {R.string.poi_all,R.string.poi_visited,R.string.poi_prices};
    private static final int[] VOLUMES = {20,30,40,50};
    private final StationSession session;
    private final Page page;
    private final Runnable catalogReady = this::invalidate;
    private final SharedPreferences prefs;
    private final LocationManager gps;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean visible, listening, mapShown, renderedLocated, navigationFailed;
    private int volume = 2;

    StationCarScreen(CarContext context) {
        this(context, Page.LIST, new StationSession());
    }
    StationCarScreen(CarContext context, Page page, StationSession session) {
        super(context);
        this.page = page;
        this.session = session;
        prefs = CarDashboardPlugin.state(context);
        gps = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        getLifecycle().addObserver(this);
    }
    private final SharedPreferences.OnSharedPreferenceChangeListener changes = (p,k) -> {
        if (k == null || "carBinding".equals(k) || "dashboard".equals(k) || "scope".equals(k)) handler.post(this::refreshDashboard);
    };
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!visible) return;
            if (sync() || renderedLocated != located()) invalidate();
            handler.postDelayed(this,15_000);
        }
    };

    private boolean sync() {
        return session.sync(CarDashboardPlugin.dashboard(getCarContext()),
                CarSnapshot.fictional() ? 0 : prefs.getLong("carBinding",0));
    }
    private void refreshDashboard() { if (visible && sync()) invalidate(); }

    @Override public void onStart(@NonNull LifecycleOwner owner) {
        visible = true;
        session.refresh = catalogReady;
        prefs.registerOnSharedPreferenceChangeListener(changes);
        sync();
        if (page == Page.LIST) CarDashboardPlugin.record(getCarContext(),"shown");
        if (session.catalog.isEmpty() && !session.failed) session.load(getCarContext().getApplicationContext());
        handler.postDelayed(tick,15_000);
        if (page != Page.SEARCH && page != Page.FILTER && page != Page.COMPARE) listen();
    }

    private void listen() {
        if (gps == null || !permission()) return;
        try {
            Location cached = gps.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (cached != null && (!located() || cached.getElapsedRealtimeNanos() > session.fix.getElapsedRealtimeNanos()))
                session.fix = cached;
            if (!listening) {
                gps.requestLocationUpdates(LocationManager.GPS_PROVIDER,15_000,0,this,Looper.getMainLooper());
                listening = true;
            }
        } catch (SecurityException | IllegalArgumentException ignored) { session.fix = null; }
    }
    @Override public void onStop(@NonNull LifecycleOwner owner) {
        visible = false;
        if (session.refresh == catalogReady) session.refresh = null;
        prefs.unregisterOnSharedPreferenceChangeListener(changes);
        handler.removeCallbacksAndMessages(null);
        if (listening) {
            try { gps.removeUpdates(this); } catch (SecurityException ignored) { }
            listening = false;
        }
        if (page == Page.MAP) {
            mapShown = false;
            CarQa.event(getCarContext(),"map_teardown");
        }
    }

    private boolean permission() {
        return ContextCompat.checkSelfPermission(getCarContext(), Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }
    private boolean located() { return session.located(permission()); }
    @Override public void onLocationChanged(@NonNull Location location) {
        if (!visible) return;
        session.fix = new Location(location);
        invalidate();
    }
    @Override public void onProviderEnabled(@NonNull String provider) { if (visible) listen(); }
    @Override public void onProviderDisabled(@NonNull String provider) { session.fix = null; invalidate(); }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }
    void hostResumed() {
        if (visible && (page == Page.LIST || page == Page.MAP || page == Page.DETAIL)) listen();
        invalidate();
    }

    private int api() { return getCarContext().getCarAppApiLevel(); }
    private int limit(int type) {
        if (api() < 2) return type == ConstraintManager.CONTENT_LIMIT_TYPE_PANE ? 2 : 6;
        try {
            int allowed = getCarContext().getCarService(ConstraintManager.class).getContentLimit(type);
            return Math.min(12,Math.max(0,allowed));
        } catch (RuntimeException unavailable) {
            return type == ConstraintManager.CONTENT_LIMIT_TYPE_PANE ? 2 : 6;
        }
    }
    private String text(int resource) { return getCarContext().getString(resource); }
    private void open(Page next) {
        if (getScreenManager().getStackSize() > 0 && getScreenManager().getTop() != this) return;
        getScreenManager().push(new StationCarScreen(getCarContext(),next,session));
    }
    private boolean current(int epoch) {
        sync();
        return epoch == session.epoch() && getLifecycle().getCurrentState() != Lifecycle.State.DESTROYED
                && (getScreenManager().getStackSize() == 0 || getScreenManager().getTop() == this);
    }
    private void choose(int epoch, String key) {
        if (!current(epoch)) return;
        session.selection = key;
        open(Page.DETAIL);
    }
    private void retry() {
        if (session.failed) session.load(getCarContext().getApplicationContext());
        session.resetOrder();
        if (page == Page.MAP) {
            CarQa.event(getCarContext(),"map_retry");
            mapShown = false;
            listen();
        }
        invalidate();
    }
    private Row link(int title, int icon, String subtitle, OnClickListener click) {
        var row = new Row.Builder().setTitle(text(title)).setOnClickListener(click).setBrowsable(true);
        if (!subtitle.isEmpty()) row.addText(subtitle);
        if (icon != 0) row.setImage(new CarIcon.Builder(IconCompat.createWithResource(getCarContext(),icon)).build());
        return row.build();
    }
    private Action action(int title, OnClickListener click) {
        return new Action.Builder().setTitle(text(title)).setOnClickListener(click).build();
    }
    private ChipSection chips(List<String> labels, int selected, IntConsumer choose) {
        var section = new ChipSection.Builder();
        for (int i = 0; i < labels.size(); i++) {
            final int index = i;
            var chip = new Chip.Builder().setTitle(labels.get(i)).setSelected(i == selected)
                    .setOnClickListener(() -> choose.accept(index));
            if (i == selected) chip.setStyle(new ChipStyle.Builder().setShape(Shape.CORNER_MEDIUM)
                    .setBackgroundColor(CarColor.createCustom(0xFFFFD362, 0xFF644907))
                    .setContentColor(CarColor.createCustom(0xFF211D14, 0xFFFFF6DC)).build());
            section.addItem(chip.build());
        }
        return section.build();
    }
    private void filter(int index) {
        session.filter = CarStations.Filter.values()[index];
        if (page == Page.FILTER) finish();
        else invalidate();
    }
    private ChipSection filters() {
        return chips(Arrays.asList(text(FILTERS[0]),text(FILTERS[1]),text(FILTERS[2])),
                session.filter.ordinal(),this::filter);
    }
    private Template filterMenu() {
        var items = new ItemList.Builder();
        for (int i=0; i<Math.min(FILTERS.length,limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST)); i++) {
            int index = i;
            items.addItem(link(FILTERS[i],0,i == session.filter.ordinal() ? text(R.string.poi_selected) : "",
                    () -> filter(index)));
        }
        return new ListTemplate.Builder().setTitle(text(R.string.poi_filter)).setHeaderAction(Action.BACK)
                .setSingleList(items.build()).build();
    }
    private String count(CarStations.Result result) {
        return isolate(result.rows().size() + "/" + result.total());
    }
    private String summary(CarStations.Result result) {
        return count(result) + " · " + text(FILTERS[session.filter.ordinal()])
                + (renderedLocated ? "" : " · " + text(R.string.poi_no_fix));
    }
    private void query(int epoch,String value) {
        if (!current(epoch) || value.equals(session.query)) return;
        session.query = value;
        invalidate();
    }
    private Template stations(boolean searching) {
        int max = limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        int epoch = session.epoch();
        boolean filtered = session.filter != CarStations.Filter.ALL || !session.query.trim().isEmpty();
        List<Row> extras = new ArrayList<>();
        if (session.failed) extras.add(link(R.string.poi_retry,0,text(R.string.poi_failed),this::retry));
        if (filtered) extras.add(link(R.string.poi_clear,0,"",() -> {
            session.query = "";
            filter(0);
        }));
        if (!searching) {
            if (CarProfile.rangeEnabled())
                extras.add(link(R.string.poi_range,R.drawable.ic_car_gauge,"",() -> CarRangeScreen.open(getCarContext())));
            CarProfile.addDemoEntry(getCarContext(),extras);
            extras.add(link(R.string.poi_map,R.drawable.ic_car_map,"",() -> open(Page.MAP)));
            if (api() < 9 && CarProfile.rangeEnabled())
                extras.add(link(R.string.poi_filter,0,text(FILTERS[session.filter.ordinal()]),() -> open(Page.FILTER)));
        }
        // Always reserve body search and the first station (or an empty-state row).
        int searchRows = !searching && max > 0 ? 1 : 0;
        int extraCount = Math.min(extras.size(),Math.max(0,max-searchRows-1));
        var result = session.results(renderedLocated,max-searchRows-extraCount,false);
        List<Row> rows = new ArrayList<>();
        if (searchRows > 0) rows.add(link(R.string.poi_search,R.drawable.ic_car_find,
                session.query.isEmpty() ? text(R.string.poi_hint) : session.query,() -> open(Page.SEARCH)));
        rows.addAll(extras.subList(0,extraCount));
        for (var match : result.rows())
            rows.add(CarStationMap.row(getCarContext(),match,session.selection,key -> choose(epoch,key))
                    .setImage(CarBitmapIconFactory.logo(getCarContext(),match.station()),Row.IMAGE_TYPE_SMALL).build());
        if (result.rows().isEmpty() && rows.size() < max) {
            if (session.failed && extraCount == 0) rows.add(extras.get(0));
            else if (!session.failed) rows.add(new Row.Builder().setTitle(text(session.loading ? R.string.poi_loading : R.string.poi_empty)).build());
        }
        String status = summary(result);
        var callback = new SearchTemplate.SearchCallback() {
            @Override public void onSearchTextChanged(@NonNull String value) { query(epoch,value); }
            @Override public void onSearchSubmitted(@NonNull String value) { query(epoch,value); }
        };
        if (api() >= (searching ? 9 : 8)) {
            try {
                var section = new RowSection.Builder().setTitle(status);
                for (Row row : rows) section.addItem(row);
                var template = new SectionedItemTemplate.Builder()
                        .setScrollStatePersistenceStrategy(SectionedItemTemplate.SCROLL_STATE_PRESERVE_INDEX);
                if (api() >= 9 && CarProfile.rangeEnabled()) template.addSection(filters());
                template.addSection(section.build());
                if (searching) template.setSearchHeader(new SearchHeader.Builder(callback)
                        .setStartHeaderAction(Action.BACK).setSearchHint(text(R.string.poi_hint))
                        .setInitialSearchText(session.query).setShowKeyboardByDefault(false).build());
                else template.setHeader(new Header.Builder().setTitle(text(R.string.poi_stations))
                        .setStartHeaderAction(Action.APP_ICON).build());
                return template.build();
            } catch (IllegalArgumentException | IllegalStateException unsupported) {
                // Builder rejected the newer template. Never open the keyboard ourselves.
            }
        }
        var items = new ItemList.Builder().setNoItemsMessage(text(R.string.poi_empty));
        for (Row row : rows) items.addItem(row);
        if (searching) return new SearchTemplate.Builder(callback).setHeaderAction(Action.BACK)
                .setShowKeyboardByDefault(false).setInitialSearchText(session.query)
                .setSearchHint(text(R.string.poi_hint) + " · " + status).setItemList(items.build()).build();
        return new ListTemplate.Builder().setTitle(text(R.string.poi_stations) + " · " + status)
                .setHeaderAction(Action.APP_ICON).setSingleList(items.build()).build();
    }

    private Template mapFailure(int reason) {
        CarQa.event(getCarContext(),"map_unavailable");
        return new MessageTemplate.Builder(text(reason)).setTitle(text(R.string.poi_map)).setHeaderAction(Action.BACK)
                .addAction(action(R.string.poi_list,this::finish)).addAction(action(R.string.poi_retry,this::retry)).build();
    }
    private Template map() {
        if (session.loading && session.catalog.isEmpty()) return new PlaceListMapTemplate.Builder().setLoading(true)
                .setTitle(text(R.string.poi_map)).setHeaderAction(Action.BACK).build();
        if (session.failed && session.catalog.isEmpty()) return mapFailure(R.string.poi_failed);
        if (!renderedLocated) return mapFailure(R.string.poi_map_fix);
        int max = limit(ConstraintManager.CONTENT_LIMIT_TYPE_PLACE_LIST);
        if (max == 0) return mapFailure(R.string.poi_map_unavailable);
        var result = session.results(true,max,true);
        if (result.rows().isEmpty()) return mapFailure(R.string.poi_empty);
        int epoch = session.epoch();
        try {
            var template = CarStationMap.build(getCarContext(),text(R.string.poi_map) + " · " + summary(result),
                    result,session.selection,key -> choose(epoch,key),api() >= 5 ? this::retry : null);
            if (!mapShown) {
                CarQa.event(getCarContext(),"map_host_template");
                CarDashboardPlugin.record(getCarContext(),"mapShown");
                mapShown = true;
            }
            return template;
        } catch (IllegalArgumentException | IllegalStateException unsupported) {
            return mapFailure(R.string.poi_map_unavailable);
        }
    }

    static Intent navigation(CarStations.Station station) {
        if (station == null || !station.located()) return null;
        return new Intent(CarContext.ACTION_NAVIGATE,Uri.parse("geo:" + station.lat() + "," + station.lon()));
    }
    void navigate(int epoch,String key,Consumer<Intent> launch) {
        if (!current(epoch) || !Objects.equals(key,session.selection)) return;
        Intent intent = navigation(CarStations.find(session.catalog,session.history,key));
        if (intent == null) return;
        try { launch.accept(intent); }
        catch (RuntimeException unavailable) {
            navigationFailed = true;
            invalidate();
            return;
        }
        CarDashboardPlugin.record(getCarContext(),"navigated");
    }
    private String liters(int amount) { return isolate(amount + " " + text(R.string.poi_liter)); }
    static String recordedEstimate(CarStations.Station station, int liters) {
        if (!station.priced() || Arrays.binarySearch(VOLUMES,liters) < 0) return "";
        return CarMoney.wholeShekels(station.lastPricePerLiter() * liters);
    }
    private String estimate(CarStations.Station station) {
        String amount = recordedEstimate(station,VOLUMES[volume]);
        return amount.isEmpty() ? "" : getCarContext().getString(R.string.poi_estimate,
                liters(VOLUMES[volume]),isolate(amount));
    }
    private Template expired() {
        return new MessageTemplate.Builder(text(R.string.poi_changed))
                .setTitle(text(R.string.poi_details)).setHeaderAction(Action.BACK).build();
    }
    private Template detail() {
        String key = session.selection;
        var station = CarStations.find(session.catalog,session.history,key);
        if (station == null) return expired();
        var pane = new Pane.Builder();
        if (api() >= 4) pane.setImage(CarBitmapIconFactory.logo(getCarContext(),station));
        int max = limit(ConstraintManager.CONTENT_LIMIT_TYPE_PANE);
        String distance = !station.located() ? text(R.string.poi_no_coords) : renderedLocated
                ? CarStationMap.distance(getCarContext(),CarStations.metersFrom(session.fix.getLatitude(),
                        session.fix.getLongitude(),station)) : text(R.string.poi_no_fix);
        var row = new Row.Builder().setTitle(station.address().isEmpty() ? station.name() : station.address())
                .addText(distance);
        if (navigationFailed) row.addText(text(R.string.poi_no_handler));
        pane.addRow(row.build());
        if (max > 1 && CarProfile.rangeEnabled()) {
            String paid = CarStationMap.paid(getCarContext(),station);
            var price = new Row.Builder().setTitle(paid.isEmpty() ? text(R.string.poi_unknown) : paid);
            if (!paid.isEmpty()) price.addText(estimate(station));
            pane.addRow(price.build());
        }
        int epoch = session.epoch();
        if (station.located()) pane.addAction(new Action.Builder().setTitle(text(R.string.poi_navigate))
                .setBackgroundColor(CarColor.PRIMARY).setOnClickListener(() -> navigate(epoch,key,getCarContext()::startCarApp)).build());
        if (CarProfile.rangeEnabled() && station.priced() && getScreenManager().getStackSize() <= 3)
            pane.addAction(action(R.string.poi_compare,() -> { if (current(epoch)) open(Page.COMPARE); }));
        return new PaneTemplate.Builder(pane.build()).setTitle(station.name()).setHeaderAction(Action.BACK).build();
    }
    private Template compare() {
        var selected = CarStations.find(session.catalog,session.history,session.selection);
        if (selected == null || !selected.priced() || !CarProfile.rangeEnabled()) return expired();
        int max = limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        var matches = CarStations.results(session.catalog,session.history,"",CarStations.Filter.PRICED,
                renderedLocated ? session.fix.getLatitude() : null,renderedLocated ? session.fix.getLongitude() : null,
                max,false);
        List<CarStations.Station> stations = new ArrayList<>();
        stations.add(selected);
        for (var match : matches.rows())
            if (stations.size() < max && !match.station().equals(selected)) stations.add(match.station());
        var items = new ItemList.Builder();
        var section = new RowSection.Builder();
        for (var station : stations) {
            var row = new Row.Builder().setTitle(station.name()).addText(CarStationMap.paid(getCarContext(),station))
                    .addText(estimate(station)).build();
            if (api() >= 9) section.addItem(row); else items.addItem(row);
        }
        if (api() >= 9) {
            List<String> choices = new ArrayList<>();
            for (int value : VOLUMES) choices.add(liters(value));
            return new SectionedItemTemplate.Builder().setHeader(new Header.Builder().setStartHeaderAction(Action.BACK)
                    .setTitle(text(R.string.poi_history)).build())
                    .addSection(chips(choices,volume,index -> { volume = index; invalidate(); }))
                    .addSection(section.build()).build();
        }
        return new ListTemplate.Builder().setTitle(text(R.string.poi_history)).setHeaderAction(Action.BACK)
                .setSingleList(items.build()).build();
    }

    @NonNull @Override public Template onGetTemplate() {
        sync();
        renderedLocated = located();
        return switch (page) {
            case LIST -> stations(false);
            case SEARCH -> stations(true);
            case FILTER -> filterMenu();
            case MAP -> map();
            case DETAIL -> detail();
            case COMPARE -> compare();
        };
    }
}
