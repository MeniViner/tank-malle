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
import androidx.car.app.navigation.model.MapController;
import androidx.car.app.navigation.model.MapWithContentTemplate;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.core.location.LocationManagerCompat;
import androidx.lifecycle.*;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.*;

@androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
final class StationCarScreen extends Screen implements DefaultLifecycleObserver, LocationListener {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static volatile List<CarStations.Station> catalog;
    enum Page { HOME, STATIONS, SEARCH, MAP, STATION, RANGE, MEASUREMENT, PARKED, FUEL_HISTORY, ALTERNATIVES }
    private final String selectedScope;
    private final String selectedKey;
    private boolean listening;
    private List<CarStations.Match> displayedStations;
    private String displayedScope;
    private boolean mapWasShown;
    private FuelMapSurface surface;
    private boolean surfaceFailed;
    private void stopSurface() {
        if (surface == null) return;
        try { getCarContext().getCarService(AppManager.class).setSurfaceCallback(null); }
        catch (RuntimeException disconnected) { }
        surface.close();
        surface=null;
    }
    private boolean displayedLocated;
    private boolean waitForMapRetry;
    private boolean retryRequested;
    private CancellationSignal pendingMapFix;

    private String searchText = "";
    private List<CarStations.Station> displayedSearchHistory;
    private final Page page;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final LocationManager gps;
    private Location fix;
    private boolean visible;
    private boolean loadingCatalog;
    private final Runnable tick = new Runnable() {
        @Override public void run() { if (visible) { invalidate(); handler.postDelayed(this,30_000); } }
    };
    private final SharedPreferences.OnSharedPreferenceChangeListener changes = (p,k) -> {
        if ("dashboard".equals(k) || "scope".equals(k)) handler.post(this::refreshDashboard);
    };

    StationCarScreen(CarContext context, Page page) {
        this(context,page,null,new StationCarService.AlertGate());
    }
    StationCarScreen(CarContext context, Page page, String selectedKey, StationCarService.AlertGate alerts) {
        super(context);
        this.alerts=alerts;
        this.selectedKey = selectedKey;
        this.page = page;
        prefs = CarDashboardPlugin.state(context);
        selectedScope = prefs.getString("scope", "");
        setWindow(context.getResources().getConfiguration());
        gps = (LocationManager)context.getSystemService(Context.LOCATION_SERVICE);
        getLifecycle().addObserver(this);
    }

    private void refreshDashboard() {
        if (!visible) return;
        if (page == Page.MAP || page == Page.HOME) {
            var history=CarStations.history(CarDashboardPlugin.dashboard(getCarContext()).optJSONArray("stations"));
            if(!history.equals(displayedSearchHistory)) displayedStations=null;
            displayedSearchHistory=history;
        }
        if (page == Page.SEARCH) {
            JSONObject data = CarDashboardPlugin.dashboard(getCarContext());
            if (CarStations.history(data.optJSONArray("stations")).equals(displayedSearchHistory)) return;
        }
        invalidate();
    }

    @Override public void onStart(@NonNull LifecycleOwner owner) {
        visible = true;
        startReadings();
        if (page == Page.FUEL_HISTORY) CarDashboardPlugin.record(getCarContext(),"receiptShown");
        if (page == Page.RANGE) CarDashboardPlugin.record(getCarContext(),"vehicleShown");
        if (page == Page.HOME) {
            CarDashboardPlugin.record(getCarContext(),"shown");
            CarEntryReminders.onEntry(getCarContext());
        }
        prefs.registerOnSharedPreferenceChangeListener(changes);
        if (catalog == null && !loadingCatalog) {
            loadingCatalog = true;
            IO.execute(() -> {
                try { catalog = CarStations.catalog(getCarContext()); } catch (Exception ignored) { }
                handler.post(() -> {
                    loadingCatalog = false;
                    if (visible) invalidate();
                });
            });
        }
        // Search results depend on the query, station history and catalog. A GPS
        // update or a clock tick must not redraw the host's active text input.
        if (page == Page.SEARCH || page == Page.FUEL_HISTORY) return;
        handler.postDelayed(tick,30_000);
        if (page == Page.RANGE || page == Page.MEASUREMENT) return;
        if (gps != null && hasLocationPermission()) {
            try {
                fix = gps.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                gps.requestLocationUpdates(LocationManager.GPS_PROVIDER,15_000,0,this,Looper.getMainLooper());
                listening = true;
            } catch (SecurityException | IllegalArgumentException ignored) { fix = null; }
        }
    }
    @Override public void onStop(@NonNull LifecycleOwner owner) {
        visible = false;
        readings.stop();
        stopSurface();
        if (pendingMapFix != null) {
            pendingMapFix.cancel();
            pendingMapFix = null;
        }
        retryRequested = false;
        handler.removeCallbacks(tick);
        prefs.unregisterOnSharedPreferenceChangeListener(changes);
        if (listening) {
            try { gps.removeUpdates(this); } catch (SecurityException ignored) { /* Permission changed during projection. */ }
            listening = false;
        }
        fix = null;
    }
    private final CarReadings readings = new CarReadings();
    private void startReadings() {
        if (visible && (page == Page.HOME || page == Page.RANGE) && getCarContext().getCarAppApiLevel() >= 6)
            readings.start(getCarContext(), () -> {
                if (visible && (page == Page.RANGE || active == Section.HOME || active == Section.FUEL)) invalidate();
            });
    }
    void onCarPermissionsResult(List<String> granted) {
        if (!visible) return;
        if (!granted.isEmpty()) startReadings();
        invalidate();
    }
    private String lastPump;
    private final StationCarService.AlertGate alerts;
    static boolean stoppedForFuel(JSONObject data, Location point) {
        return !data.optBoolean("electric") && point!=null && point.hasSpeed()
                && point.getSpeed()>=0 && point.getSpeed()<=2.0f;
    }
    @Override public void onLocationChanged(@NonNull Location value) {
        fix = value;
        if (page == Page.MAP && surface!=null && visible && usableFix(60_000,40)) {
            JSONObject data = CarDashboardPlugin.dashboard(getCarContext());
            CarStations.Station pump = stationAtPump(data);
            long now = SystemClock.elapsedRealtime();
            if (pump == null) lastPump = null;
            else if (!pump.key().equals(lastPump) && !data.optString("scope").isEmpty()
                    && stoppedForFuel(data,value) && alerts.claim(now)) {
                lastPump = pump.key();
                Action save = parkedAction("תעד תדלוק", () -> markStop(data,pump));
                try {
                    getCarContext().getCarService(AppManager.class).showAlert(new Alert.Builder(74,
                            CarText.create(pump.name()), 9000).addAction(save).build());
                } catch (RuntimeException unsupported) { /* The quick tab is always available. */ }
            }
        }
        invalidate();
    }
    @Override public void onProviderDisabled(@NonNull String provider) { fix = null; invalidate(); }
    @Override public void onProviderEnabled(@NonNull String provider) {}
    @Override public void onStatusChanged(String provider,int status,Bundle extras) {}

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(getCarContext(), Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }
    private boolean usableFix(long maxAgeMs, float maxAccuracy) {
        long age = fix == null ? Long.MAX_VALUE : SystemClock.elapsedRealtime() - fix.getElapsedRealtimeNanos()/1_000_000;
        return hasLocationPermission() && fix != null && age >= 0 && age <= maxAgeMs && fix.hasAccuracy() && fix.getAccuracy() <= maxAccuracy;
    }
    private List<CarStations.Match> nearby(JSONObject data, long maxAgeMs, float maxAccuracy) {
        boolean usable = usableFix(maxAgeMs, maxAccuracy);
        return CarStations.rank(catalog == null ? Collections.emptyList() : catalog, CarStations.history(data.optJSONArray("stations")),
                usable ? fix.getLatitude() : null, usable ? fix.getLongitude() : null);
    }
    private CarStations.Station stationAtPump(JSONObject data) {
        if (fix == null || catalog == null) return null;
        return CarStations.atPump(nearby(data, 60_000, 40));
    }
    private void markStop(JSONObject data, CarStations.Station suggested) {
        if (!data.optString("scope").equals(prefs.getString("scope",""))) { invalidate(); return; }
        CarContext context = getCarContext();
        CarStations.Station current = stationAtPump(data);
        if (suggested == null || current == null || !suggested.key().equals(current.key())
                || CarDashboardPlugin.dashboard(context).optBoolean("electric")) {
            CarToast.makeText(context, "המיקום השתנה. אפשר לבחור רישום בעצירה.", CarToast.LENGTH_LONG).show();
            invalidate();
            return;
        }
        boolean saved = ParkedStops.mark(context, data.optString("scope"), "fillup", current, usableFix(60_000, 40) ? fix : null, System.currentTimeMillis());
        String text = saved ? "העצירה נשמרה. בחניה משלימים את הפרטים באפליקציה." : "יש לפתוח את האפליקציה בחניה ולבדוק את הטיוטות.";
        CarToast.makeText(context, text, CarToast.LENGTH_LONG).show();
    }
    private void navigate(CarStations.Station s) {
        if (!s.located() || !selectedScope.equals(prefs.getString("scope",""))) return;
        Uri destination = Uri.parse("geo:" + s.lat() + "," + s.lon() + "?q=" + Uri.encode(s.name()));
        try { getCarContext().startCarApp(new Intent(CarContext.ACTION_NAVIGATE, destination));
            CarDashboardPlugin.record(getCarContext(),"navigated"); }
        catch (RuntimeException unavailable) { CarToast.makeText(getCarContext(),"אין יישום ניווט זמין",CarToast.LENGTH_SHORT).show(); }
    }
    private record FuelRange(String shortText, String detail, double liters) {}

    private FuelRange range(JSONObject data, long now) {
        JSONObject r = data.optJSONObject("range");
        if (r == null || now < r.optLong("asOf") || now - r.optLong("asOf") > 86_400_000) return null;
        long start = r.optLong("dayStart"), end = r.optLong("dayEnd");
        if (!(r.optDouble("rate") > 0) || end <= start) return null;
        double liters = r.optDouble("liters"), km = Math.max(0,(liters-r.optDouble("reserve"))/r.optDouble("rate"));
        boolean partial = r.optBoolean("partialGps");
        boolean measured = r.optBoolean("hasGps", r.optDouble("todayGps", 0) > 0);
        String prefix = "עדכון אחרון · ";
        if (r.optDouble("capacity") > 0 && Double.isFinite(r.optDouble("rawLiters"))
                && now < end && now - r.optLong("asOf") <= 8*3_600_000) {
            try (TripStore store = new TripStore(getCarContext())) {
                TripStore.Today captured = store.today(data.optString("scope"),r.optLong("gpsFrom"),start,now);
                partial |= captured.incomplete();
                if (captured.km() + .000001 >= r.optDouble("todayGps",0)) {
                    CarRange.Projection live = CarRange.project(r.optDouble("rawLiters"),r.optDouble("capacity"),r.optDouble("rate"),r.optDouble("reserve"),
                        r.optDouble("dailyKm"),r.optDouble("dayKm"),r.optDouble("coverage",0),captured.km(),captured.incomplete(),
                        r.optLong("from"),start,end,now);
                    if (live == null) return null;
                    measured |= captured.km() > 0;
                    liters = live.liters(); km = live.kmToReserve(); prefix = "";
                }
            }
        }
        if (!Double.isFinite(liters) || !Double.isFinite(km)) return null;
        String source = partial ? "קליטת GPS חלקית" : measured ? "לפי מרחק והרגלי נסיעה" :
                r.has("hasGps") ? "לפי הרגלי נסיעה" : "לפי הצריכה שנלמדה";
        String distance = "כ־" + Math.round(km) + " ק״מ עד הרזרבה";
        return new FuelRange("כ־" + Math.round(km) + " ק״מ לרזרבה", prefix + "כ־" + Math.round(liters) + " ל׳ · " + distance + " · " + source, liters);
    }
    private void open(Page next) {
        getScreenManager().push(new StationCarScreen(getCarContext(), next,null,alerts));
    }

    private void showStation(CarStations.Station station) {
        getScreenManager().push(new StationCarScreen(getCarContext(), Page.STATION, station.key(),alerts));
    }

    private int limit(int type) {
        CarContext context = getCarContext();
        if (context.getCarAppApiLevel() < 2) return 6;
        int allowed = context.getCarService(ConstraintManager.class).getContentLimit(type);
        return Math.min(12, Math.max(0, allowed));
    }

    private record Tile(CarIcon icon, String title, String text, OnClickListener click) {
        GridItem standard() {
            return new GridItem.Builder().setImage(icon, GridItem.IMAGE_TYPE_LARGE)
                    .setTitle(title).setText(text).setOnClickListener(click).build();
        }
    }
    private Tile tile(int resource, String title, String text, OnClickListener click) {
        return new Tile(icon(resource), title, text, click);
    }

    // Keep the experimental API isolated. The same actions (including parked-only
    // delegates) and data are used by both generations of projection hosts.
    @androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
    private static final class Brand {
        static void style(TabTemplate.Builder tabs) {
            tabs.setStyle(new TabStyle.Builder().setShape(Shape.CORNER_MEDIUM)
                    .setSelectedBackgroundColor(CarColor.createCustom(0xFFFFD362, 0xFF644907))
                    .setTextColor(CarColor.createCustom(0xFF211D14, 0xFFFFF6DC)).build());
        }
        static ChipSection chips(List<String> labels, int selected, java.util.function.IntConsumer choose) {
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
        static CondensedSection cards(List<Tile> items, boolean tallWindow) {
            var section = new CondensedSection.Builder();
            for (int i = 0; i < items.size(); i++) {
                Tile tile = items.get(i);
                CarColor fill = i == 0 ? CarColor.createCustom(0xFFFFE7A4, 0xFF4E3D19)
                        : CarColor.createCustom(0xFFFAF7F0, 0xFF292A2D);
                var surface = new Background.Builder().setColor(fill).build();
                var style = new CondensedItemStyle.Builder().setShape(Shape.CORNER_MEDIUM).setBackground(surface).build();
                section.addItem(new CondensedItem.Builder().setLeadingImage(tile.icon(), tallWindow
                                ? CondensedItem.IMAGE_TYPE_MEDIUM : CondensedItem.IMAGE_TYPE_SMALL)
                        .setTitle(tile.title()).setText(tile.text()).setStyle(style).setOnClickListener(tile.click()).build());
            }
            return section.build();
        }
    }

    // The tab header is owned by Android Auto. Child headers (including their
    // actions) are ignored, so search and map must be destinations in the body.
    private enum Section {
        HOME("בית הרכב", R.drawable.ic_car_tab_home),
        STATIONS("תחנות דלק", R.drawable.ic_car_tab_pump),
        FUEL("דלק וטווח", R.drawable.ic_car_gauge),
        QUICK("תיעוד תדלוק", R.drawable.ic_car_journal);
        final String label;
        final int icon;
        Section(String label, int icon) { this.label = label; this.icon = icon; }
    }
    private Section active = Section.HOME;
    private boolean tallWindow;

    void setWindow(android.content.res.Configuration configuration) {
        tallWindow = configuration.screenWidthDp >= 720 && configuration.screenHeightDp >= 540;
    }
    void hostResumed() {
        // Android Auto owns keyboard focus. A repeated launch must not clear the query.
        if (page != Page.SEARCH) invalidate();
    }
    private CarIcon icon(int resource) {
        return new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), resource)).build();
    }
    private void select(Section section) {
        if (active == section) return;
        active = section;
        if (active == Section.QUICK) CarDashboardPlugin.record(getCarContext(), "quickShown");
        if (active == Section.FUEL) CarDashboardPlugin.record(getCarContext(), "vehicleShown");
        if (active == Section.STATIONS) displayedStations = null;
        invalidate();
    }
    private Template home(JSONObject data) {
        if (getCarContext().getCarAppApiLevel() < 6) return legacyHome(data);
        TabTemplate.Builder tabs = new TabTemplate.Builder(new TabTemplate.TabCallback() {
            @Override public void onTabSelected(@NonNull String id) {
                for (Section section : Section.values()) if (section.name().equals(id)) select(section);
            }
        }).setHeaderAction(Action.APP_ICON);
        for (Section section : Section.values()) {
            tabs.addTab(new Tab.Builder().setContentId(section.name()).setTitle(section.label)
                    .setIcon(icon(section.icon)).build());
        }
        Template content = switch (active) {
            case STATIONS -> stationContent(data,false);
            case HOME -> overview(data);
            case FUEL -> tank(data);
            case QUICK -> parked(data);
        };
        if (getCarContext().getCarAppApiLevel() >= 9) Brand.style(tabs);
        return tabs.setActiveTabContentId(active.name()).setTabContents(new TabContents.Builder(content).build()).build();
    }
    private String rangeLabel(FuelRange estimate) {
        if (readings.rangeMeters != null)
            return readings.rangeMeters<1000 ? "פחות מק״מ לפי הרכב" : Math.round(readings.rangeMeters/1000)+" ק״מ לפי הרכב";
        return estimate == null ? "אין אומדן עדכני" : estimate.shortText();
    }

    private Template overview(JSONObject data) {
        List<Tile> items = new ArrayList<>();
        FuelRange estimate = data.optBoolean("electric") ? null : range(data,System.currentTimeMillis());
        JSONObject tank = data.optJSONObject("range");
        double percent = readings.fuel != null ? readings.fuel : estimate != null && tank.optDouble("capacity")>0
                ? 100*estimate.liters()/tank.optDouble("capacity") : Double.NaN;
        if (!data.optBoolean("electric") || readings.rangeMeters != null) {
            CarIcon gauge = !data.optBoolean("electric") && Double.isFinite(percent)
                    ? CarBitmapIconFactory.gauge(percent) : icon(R.drawable.ic_car_gauge);
            String brief=rangeLabel(estimate);
            if (readings.fuel!=null && !data.optBoolean("electric"))
                brief=Math.round(readings.fuel)+"% דלק · "+brief;
            else if (Double.isFinite(percent))
                brief="כ־"+Math.round(Math.max(0,Math.min(100,percent)))+"% · "+brief;
            items.add(new Tile(gauge,"טווח נסיעה",brief,() -> open(Page.RANGE)));
        }
        var nearby=nearby(data,120_000,100);
        String mapBrief=usableFix(120_000,100) && !nearby.isEmpty()
                ? nearby.get(0).station().name() : "תחנות דלק באזור";
        items.add(tile(R.drawable.ic_car_map,"מפת תחנות",mapBrief,() -> open(Page.MAP)));
        items.add(tile(R.drawable.ic_car_find,"חיפוש תחנה","שם, רשת או כתובת",() -> openSearchOrStations(true)));
        int api=getCarContext().getCarAppApiLevel();
        int maxList=limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        List<Row> summary=homeFuelRows(data);
        if (api<8) {
            var rows=new ItemList.Builder();
            int count=Math.min(items.size(),maxList);
            for(Tile item:items.subList(0,count))
                rows.addItem(new Row.Builder().setTitle(item.title()).setImage(item.icon())
                        .addText(CarBitmapIconFactory.highlight(item.text())).setOnClickListener(item.click()).build());
            for(Row row:summary.subList(0,Math.min(summary.size(),Math.max(0,maxList-count)))) rows.addItem(row);
            return new ListTemplate.Builder().setSingleList(rows.build()).build();
        }
        var result=new SectionedItemTemplate.Builder();
        CarStations.Station pump=!data.optString("scope").isEmpty() && stoppedForFuel(data,fix) ? stationAtPump(data) : null;
        if(api>=9 && pump!=null)
            result.addSection(new BannerSection.Builder().addItem(new Banner.Builder()
                    .setTitle(pump.name()).setLeadingImage(CarBitmapIconFactory.logo(getCarContext(),pump))
                    .addTrailingAction(parkedAction("תעד תדלוק",() -> markStop(data,pump))).build()).build());
        int count=Math.min(items.size(),limit(ConstraintManager.CONTENT_LIMIT_TYPE_GRID));
        if(count==0) {
            var rows=new RowSection.Builder();
            count=Math.min(items.size(),maxList);
            for(Tile item:items.subList(0,count)) rows.addItem(link(item.title(),item.text(),item.click()));
            if(count>0) result.addSection(rows.build());
        } else if(api>=9) result.addSection(Brand.cards(items.subList(0,count),tallWindow));
        else {
            var grid=new GridSection.Builder().setItemSize(tallWindow ? GridSection.ITEM_SIZE_MEDIUM : GridSection.ITEM_SIZE_SMALL);
            for(Tile item:items.subList(0,count)) grid.addItem(item.standard());
            result.addSection(grid.build());
        }
        // Keep the essential POI shortcuts first; remaining host capacity may
        // show a small, read-only fuel summary, not a financial dashboard.
        int extra=Math.min(summary.size(),Math.max(0,maxList-count));
        if(extra>0) {
            var section=new RowSection.Builder().setTitle("מהתדלוקים שלך");
            for(Row row:summary.subList(0,extra)) section.addItem(row);
            result.addSection(section.build());
        }
        if(count==0 && extra==0 && (api<9 || pump==null)) return message("בית הרכב","תצוגת הרשימה אינה זמינה במסך הזה.");
        return result.build();
    }

    private List<Row> homeFuelRows(JSONObject data) {
        List<Row> rows=new ArrayList<>();
        JSONObject summary=data.optJSONObject("fuelSummary");
        if(data.optBoolean("electric") || summary==null) return rows;
        String average=summary.optString("consumption","");
        if(!average.isEmpty() && !average.equals("null"))
            rows.add(new Row.Builder().setTitle("צריכת דלק ממוצעת")
                    .addText(CarBitmapIconFactory.highlight(average)).build());
        JSONArray history=summary.optJSONArray("history");
        JSONObject last=history==null ? null : history.optJSONObject(0);
        if(last!=null && !last.optString("body").isEmpty()) {
            Row.Builder row=new Row.Builder().setTitle("תדלוק אחרון · "+last.optString("title",""))
                    .addText(last.optString("body"));
            if(!last.optString("paid").isEmpty()) row.addText(CarBitmapIconFactory.highlight(last.optString("paid")));
            rows.add(row.build());
        }
        return rows;
    }

    private Action parkedAction(String title, OnClickListener click) {
        return new Action.Builder().setTitle(title).setOnClickListener(ParkedOnlyOnClickListener.create(click)).build();
    }
    private Template legacyHome(JSONObject data) {
        ItemList.Builder tiles = new ItemList.Builder();
        List<CarStations.Match> matches = nearby(data,120_000,100);
        String first = !usableFix(120_000, 100) ? "ממתין למיקום" :
                matches.isEmpty() ? "תחנות לפי המיקום" : matches.get(0).station().name();
        tiles.addItem(tile(R.drawable.ic_car_map, "מפת תחנות", first, () -> open(Page.MAP)).standard());
        tiles.addItem(tile(R.drawable.ic_car_pump, "תחנות", "חיפוש וניווט", () -> open(Page.STATIONS)).standard());
        if(!data.optBoolean("electric")) {
            tiles.addItem(tile(R.drawable.ic_car_gauge,"טווח נסיעה",rangeLabel(range(data,System.currentTimeMillis())),
                    () -> open(Page.RANGE)).standard());
            tiles.addItem(tile(R.drawable.ic_car_journal,"תיעוד תדלוק","טיוטה בחניה",
                    ParkedOnlyOnClickListener.create(() -> open(Page.PARKED))).standard());
        }
        Action search = new Action.Builder().setTitle("חיפוש תחנה")
                .setIcon(new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), R.drawable.ic_car_search)).build())
                .setOnClickListener(() -> open(Page.SEARCH)).build();
        GridTemplate.Builder grid = new GridTemplate.Builder().setTitle("בית הרכב").setHeaderAction(Action.APP_ICON)
                .setActionStrip(new ActionStrip.Builder().addAction(search).build())
                .setSingleList(tiles.build());
        return grid.build();
    }

    private Row link(String title, String body, OnClickListener click) {
        Row.Builder row = new Row.Builder().setTitle(title).setBrowsable(true).setOnClickListener(click);
        if (!body.isEmpty()) row.addText(body);
        return row.build();
    }

    private Template list(String title, ItemList.Builder rows) {
        return new ListTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK)
                .setSingleList(rows.build()).build();
    }

    private Template message(String title, String body) {
        return new MessageTemplate.Builder(body).setTitle(title).setHeaderAction(Action.BACK).build();
    }

    private Template tank(JSONObject data) {
        ItemList.Builder rows = new ItemList.Builder();
        FuelRange estimate = data.optBoolean("electric") ? null : range(data,System.currentTimeMillis());
        Row.Builder rangeRow=new Row.Builder().setTitle("טווח נסיעה").addText(CarBitmapIconFactory.highlight(rangeLabel(estimate)));
        JSONObject tank=data.optJSONObject("range");
        double percent=readings.fuel!=null ? readings.fuel : estimate!=null && tank!=null && tank.optDouble("capacity")>0
                ? 100*estimate.liters()/tank.optDouble("capacity") : Double.NaN;
        if(!data.optBoolean("electric") && Double.isFinite(percent))
            rangeRow.setImage(CarBitmapIconFactory.gauge(percent),Row.IMAGE_TYPE_LARGE);
        rows.addItem(rangeRow.build());
        if (!data.optBoolean("electric") && readings.fuel!=null)
            rows.addItem(new Row.Builder().setTitle("דלק במכל").addText(Math.round(readings.fuel)+"% לפי הרכב").build());
        if (estimate!=null)
            rows.addItem(new Row.Builder().setTitle("אומדן עד הרזרבה").addText(estimate.detail()).build());
        if (getCarContext().getCarAppApiLevel() >= 6 && !CarReadings.missing(getCarContext()).isEmpty()) {
            rows.addItem(link("חיבור לנתוני הרכב", "בחניה · אישור דלק ומד מרחק בטלפון",
                    ParkedOnlyOnClickListener.create(() -> {
                        var permissions=CarReadings.missing(getCarContext());
                        if(permissions.isEmpty()) return;
                        try { getCarContext().requestPermissions(permissions,(granted,denied) -> onCarPermissionsResult(granted)); }
                        catch(RuntimeException unsupported) {
                            CarToast.makeText(getCarContext(),"נתוני הרכב אינם זמינים",CarToast.LENGTH_SHORT).show();
                        }
                    })));
        }
        JSONObject summary=data.optJSONObject("fuelSummary");
        int maximum=limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        if (!data.optBoolean("electric") && summary!=null) {
            String average=summary.optString("consumption","");
            String recent=summary.optString("lastConsumption","");
            if (!average.isEmpty() && !average.equals("null")) {
                Row.Builder consumption=new Row.Builder().setTitle("צריכת דלק לפי תדלוקים").addText(average);
                if (!recent.isEmpty() && !recent.equals("null")) consumption.addText("אחרונה · "+recent);
                rows.addItem(consumption.build());
            }
        }
        for(Row row:homeFuelRows(data))
            if(row.getTitle().toString().startsWith("תדלוק אחרון")) rows.addItem(row);
        rows.addItem(link("תחנות דלק","חיפוש וניווט",() -> open(Page.STATIONS)));
        if (!data.optBoolean("electric"))
            rows.addItem(new Row.Builder().setTitle("איך פועלת מדידת נסיעות?")
                    .setImage(icon(R.drawable.ic_car_trip_info)).addText("בחניה · מה מודדים ואיך זה עוזר")
                    .setOnClickListener(ParkedOnlyOnClickListener.create(() -> open(Page.MEASUREMENT))).build());
        ItemList result=rows.build();
        List<Item> shown=result.getItems().subList(0,Math.min(maximum,result.getItems().size()));
        if(shown.isEmpty()) return message("דלק וטווח נסיעה","המידע אינו זמין במסך הזה.");
        if(page==Page.HOME && getCarContext().getCarAppApiLevel()>=8) {
            var section=new RowSection.Builder().setTitle("דלק וטווח נסיעה");
            for(Item item:shown) section.addItem((Row)item);
            return new SectionedItemTemplate.Builder().addSection(section.build()).build();
        }
        ItemList.Builder limited=new ItemList.Builder();
        for (Item item:shown) limited.addItem(item);
        if(page==Page.HOME) return new ListTemplate.Builder().setSingleList(limited.build()).build();
        return list("דלק וטווח נסיעה", limited);
    }

    private JSONArray fuelHistory(JSONObject data) {
        JSONObject summary=data.optJSONObject("fuelSummary");
        return summary==null ? null : summary.optJSONArray("history");
    }

    private Template fuelHistoryPage(JSONObject data) {
        if (data.optBoolean("electric") || !selectedScope.equals(data.optString("scope"))) return message("תדלוקים אחרונים","בחרו רכב מתאים בטלפון.");
        JSONArray history=fuelHistory(data);
        var rows=new ItemList.Builder().setNoItemsMessage("אין תדלוקים קודמים זמינים.");
        for (int i=0;history!=null && i<Math.min(history.length(),limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST));i++) {
            JSONObject item=history.optJSONObject(i);
            if (item==null) continue;
            var row=new Row.Builder().setTitle(item.optString("title","תדלוק"));
            if (!item.optString("body").isEmpty()) row.addText(item.optString("body"));
            if (!item.optString("paid").isEmpty()) row.addText(item.optString("paid"));
            rows.addItem(row.build());
        }
        return list("תדלוקים אחרונים",rows);
    }

    private Template parked(JSONObject data) {
        if (data.optString("scope").isEmpty()) return message("רישום תדלוק","בחניה, בוחרים רכב בטלפון.");
        if (data.optBoolean("electric")) return message("רישום תדלוק","הרכב הנבחר חשמלי.");
        CarStations.Station pump=stationAtPump(data);
        Row row=pump==null
                ? new Row.Builder().setTitle("אין תחנה מזוהה").addText("לרישום נדרש מיקום מדויק בתחנת דלק מוכרת").build()
                : new Row.Builder().setTitle("תעד תדלוק").addText(pump.name()+" · טיוטה להשלמה בטלפון")
                    .setOnClickListener(ParkedOnlyOnClickListener.create(() -> markStop(data,pump))).build();
        JSONArray history=fuelHistory(data);
        Row historyLink=history!=null && history.length()>0 && limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST)>1
                ? link("תדלוקים אחרונים","תיעוד דלק · בחניה",ParkedOnlyOnClickListener.create(() -> open(Page.FUEL_HISTORY))) : null;
        if(page==Page.HOME && getCarContext().getCarAppApiLevel()>=8) {
            var section=new RowSection.Builder().addItem(row);
            if (historyLink!=null) section.addItem(historyLink);
            return new SectionedItemTemplate.Builder().addSection(section.build()).build();
        }
        var rows=new ItemList.Builder().addItem(row);
        if (historyLink!=null) rows.addItem(historyLink);
        return list("רישום תדלוק",rows);
    }

    // Keep the published POI titles stable while driving. A reorder is a new template step
    // on older hosts. Reopening the screen or the host's explicit refresh requests a new set.
    private List<CarStations.Match> visibleStations(JSONObject data, boolean located) {
        String scope = data.optString("scope");
        if (displayedStations != null && scope.equals(displayedScope) && located == displayedLocated)
            return displayedStations;
        List<CarStations.Match> matches = nearby(data, 120_000, 100);
        if ((catalog != null || !loadingCatalog) && (!matches.isEmpty() || located)) {
            displayedStations = matches;
            displayedScope = scope;
            displayedLocated = located;
        }
        return matches;
    }

    private void openSearchOrStations(boolean forceSearch) {
        Page target=forceSearch || !searchText.trim().isEmpty() ? Page.SEARCH : Page.STATIONS;
        var destination=new StationCarScreen(getCarContext(),target,null,alerts);
        destination.searchText=searchText;
        getScreenManager().push(destination);
    }

    private void refreshMap() {
        surfaceFailed=false;
        displayedStations=null;
        waitForMapRetry=false;
        if(surface!=null) surface.recenter();
        invalidate();
    }

    private void retryMapLocation() {
        surfaceFailed = false;
        waitForMapRetry = false;
        retryRequested = true;
        if (pendingMapFix == null && gps != null && hasLocationPermission() && !usableFix(120_000, 100)) {
            CancellationSignal request = new CancellationSignal();
            pendingMapFix = request;
            try {
                LocationManagerCompat.getCurrentLocation(gps, LocationManager.GPS_PROVIDER, request,
                        ContextCompat.getMainExecutor(getCarContext()), value -> {
                            if (pendingMapFix != request) return;
                            pendingMapFix = null;
                            if (value != null && !usableFix(120_000, 100)) fix = value;
                            invalidate();
                        });
            } catch (SecurityException | IllegalArgumentException unavailable) {
                pendingMapFix = null;
            }
        }
        invalidate();
    }

    private enum StationFilter { ALL, VISITED, PRICED }
    private StationFilter stationFilter=StationFilter.ALL;
    private SearchHeader searchHeader(boolean back) {
        var header = new SearchHeader.Builder(new SearchCallback() {
            @Override public void onSearchTextChanged(@NonNull String query) {
                if (!query.equals(searchText)) { searchText=query; invalidate(); }
            }
            @Override public void onSearchSubmitted(@NonNull String query) { onSearchTextChanged(query); }
        }).setInitialSearchText(searchText).setSearchHint(back ? "חיפוש · * מחיר אחרון מהיומן" : "שם תחנה, רשת או כתובת").setShowKeyboardByDefault(false);
        if (back) header.setStartHeaderAction(Action.BACK);
        return header.build();
    }
    private Template stationContent(JSONObject data, boolean mapPage) {
        int api=getCarContext().getCarAppApiLevel();
        int max=limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        boolean located=usableFix(120_000,100);
        List<Row> rows=new ArrayList<>();
        List<CarStations.Station> pins=new ArrayList<>();
        if(!mapPage && max>=3) rows.add(link("מפת תחנות","מפה אינטראקטיבית", () -> {
            var destination=new StationCarScreen(getCarContext(),Page.MAP,null,alerts);
            destination.searchText=searchText;
            getScreenManager().push(destination);
        }));
        // Tab hosts may suppress the child header. Keep search reachable in the body.
        if(api<9 || !mapPage) rows.add(link("חיפוש תחנה","שם, רשת או כתובת",() -> openSearchOrStations(true)));
        int available=Math.max(0,max-rows.size());
        if(api>=9 && !searchText.trim().isEmpty()) {
            pins.addAll(CarStations.search(catalog==null ? Collections.emptyList() : catalog,
                    CarStations.history(data.optJSONArray("stations")),searchText,available));
        } else {
            for(var match:visibleStations(data,located)) {
                if(pins.size()>=available) break;
                CarStations.Station station=match.station();
                if(!mapPage && api>=9 && (stationFilter==StationFilter.VISITED && !station.visited()
                        || stationFilter==StationFilter.PRICED && station.paid().isEmpty())) continue;
                pins.add(station);
            }
        }
        int ordinal=0;
        for(var station:pins) {
            String detail=located ? String.format(Locale.forLanguageTag("he-IL"),"%.1f ק״מ בקו אווירי",
                    CarStations.metersFrom(fix.getLatitude(),fix.getLongitude(),station)/1000) : station.address();
            var row=new Row.Builder().setTitle((mapPage ? (++ordinal)+". " : "")+station.name())
                    .setImage(CarBitmapIconFactory.logo(getCarContext(),station),Row.IMAGE_TYPE_LARGE)
                    .setOnClickListener(() -> showStation(station)).setBrowsable(true);
            if(!station.paid().isEmpty()) row.addText(CarBitmapIconFactory.highlight(station.paid()));
            if(!detail.isEmpty()) row.addText(detail);
            rows.add(row.build());
        }
        if(pins.isEmpty()) rows.add(new Row.Builder().setTitle(loadingCatalog ? "טוען תחנות" :
                searchText.isEmpty() && !located ? "אין מיקום עדכני · אפשר לחפש תחנה" : "לא נמצאו תחנות").build());
        Template content;
        if(api>=8) {
            var section=new RowSection.Builder();
            for(Row row:rows.subList(0,Math.min(max,rows.size()))) section.addItem(row);
            var builder=new SectionedItemTemplate.Builder();
            if(api>=9 && !mapPage) builder.addSection(Brand.chips(List.of("הכול","מהיומן","מחיר מתועד"),
                    stationFilter.ordinal(),index -> {
                        StationFilter next=StationFilter.values()[index];
                        if(stationFilter!=next) { stationFilter=next; invalidate(); }
                    }));
            builder.addSection(section.build());
            if(api>=9 && mapPage) builder.setSearchHeader(searchHeader(true));
            else if(mapPage) builder.setHeader(new Header.Builder().setTitle("תחנות · * מחיר אחרון מהיומן").setStartHeaderAction(Action.BACK).build());
            content=builder.build();
        } else {
            var items=new ItemList.Builder();
            for(Row row:rows.subList(0,Math.min(max,rows.size()))) items.addItem(row);
            var builder=new ListTemplate.Builder().setSingleList(items.build());
            if(mapPage) builder.setHeaderAction(Action.BACK).setTitle("תחנות · * מחיר אחרון מהיומן");
            content=builder.build();
        }
        if(!mapPage) return content;
        if(surface==null) {
            surface=new FuelMapSurface(getCarContext(),this::showStation,this::mapFailure,() -> {
                if (!mapWasShown && visible) {
                    CarDashboardPlugin.record(getCarContext(),"mapShown");
                    mapWasShown=true;
                }
            });
            try { getCarContext().getCarService(AppManager.class).setSurfaceCallback(surface); }
            catch(RuntimeException unavailable) { surfaceFailed=true; stopSurface(); return map(data); }
        }
        surface.update(pins,located ? fix : null);
        var strip=new ActionStrip.Builder().addAction(Action.PAN)
                .addAction(new Action.Builder().setIcon(icon(R.drawable.ic_car_map))
                        .setOnClickListener(this::refreshMap).build()).build();
        var controller=new MapController.Builder().setMapActionStrip(strip).build();
        return new MapWithContentTemplate.Builder().setMapController(controller).setContentTemplate(content).build();
    }

    private void mapFailure() {
        surfaceFailed=true;
        stopSurface();
        invalidate();
    }

    private Template map(JSONObject data) {
        if(surfaceFailed && (!usableFix(120_000,100) || !searchText.trim().isEmpty()))
            return new MessageTemplate.Builder("טעינת המפה נכשלה. אפשר לעבור לתחנות ולחיפוש.")
                    .setTitle("מפת תחנות").setHeaderAction(Action.BACK)
                    .addAction(new Action.Builder().setTitle(searchText.trim().isEmpty() ? "לרשימת התחנות" : "להמשך החיפוש").setOnClickListener(() -> openSearchOrStations(false)).build())
                    .addAction(new Action.Builder().setTitle("רענון המפה").setOnClickListener(this::refreshMap).build()).build();
        if(getCarContext().getCarAppApiLevel()>=7 && !surfaceFailed) return stationContent(data,true);
        boolean located = usableFix(120_000, 100);
        boolean keepPins = hasLocationPermission() && displayedLocated && displayedStations != null
                && data.optString("scope").equals(displayedScope);
        if ((!located && !keepPins) || waitForMapRetry) {
            waitForMapRetry = !retryRequested;
            displayedStations = null;
            // Keeping the title and message stable makes repeated GPS checks a template refresh.
            String instruction = hasLocationPermission()
                    ? "לפתיחת המפה דרוש מיקום עדכני. התחנות מהיומן זמינות גם בלי מיקום."
                    : "בחניה, יש לאפשר לטנק מלא גישה למיקום מדויק בטלפון.";
            String retryLabel = located ? "פתיחת המפה" : pendingMapFix != null ? "מחפש מיקום…" : "בדיקה מחדש";
            return new MessageTemplate.Builder(instruction).setTitle("מפת תחנות").setHeaderAction(Action.BACK)
                    .addAction(new Action.Builder().setTitle(retryLabel).setOnClickListener(this::retryMapLocation).build())
                    .addAction(new Action.Builder().setTitle(searchText.trim().isEmpty() ? "לרשימת התחנות" : "להמשך החיפוש").setOnClickListener(() -> openSearchOrStations(false)).build()).build();
        }
        retryRequested = false;
        if (catalog == null && loadingCatalog)
            return new PlaceListMapTemplate.Builder().setTitle("מפת תחנות").setHeaderAction(Action.BACK).setLoading(true).build();
        List<CarStations.Match> matches = visibleStations(data, true);
        int count = limit(ConstraintManager.CONTENT_LIMIT_TYPE_PLACE_LIST);
        if (count == 0 || matches.isEmpty()) {
            return new MessageTemplate.Builder(count == 0 ? "תצוגת המפה אינה זמינה במסך הזה." :
                    catalog == null ? "רשימת התחנות לא נטענה." : "לא נמצאו תחנות בטווח 50 ק״מ.")
                    .setTitle("מפת תחנות").setHeaderAction(Action.BACK)
                    .addAction(new Action.Builder().setTitle(searchText.trim().isEmpty() ? "לרשימת התחנות" : "להמשך החיפוש").setOnClickListener(() -> openSearchOrStations(false)).build())
                    .addAction(new Action.Builder().setTitle("רענון המפה").setOnClickListener(this::refreshMap).build()).build();
        }
        // Pins already carry positions. Do not ask the projection host to start a second
        // location subscription: its fused provider can be missing even when GPS is available.
        Template template = CarStationMap.build(matches, count, true, this::showStation,
                getCarContext().getCarAppApiLevel() >= 5 ? this::refreshMap : null);
        return template;
    }

    private Template stations(JSONObject data) {
        boolean located = usableFix(120_000, 100);
        if (catalog == null && loadingCatalog && located)
            return new ListTemplate.Builder().setTitle("תחנות באזור").setHeaderAction(Action.BACK).setLoading(true).build();
        List<CarStations.Match> matches = visibleStations(data, located);
        ItemList.Builder rows = new ItemList.Builder();
        int allowed = limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        if (allowed > 0) rows.addItem(new Row.Builder().setTitle("חיפוש תחנה").addText("שם התחנה, הרשת או הכתובת")
                .setImage(icon(R.drawable.ic_car_find), Row.IMAGE_TYPE_SMALL).setBrowsable(true).setOnClickListener(() -> open(Page.SEARCH)).build());
        if (page == Page.HOME && allowed > 1) {
            rows.addItem(new Row.Builder().setTitle("מפת תחנות").setImage(icon(R.drawable.ic_car_map), Row.IMAGE_TYPE_SMALL)
                    .setBrowsable(true).setOnClickListener(() -> open(Page.MAP)).build());
            allowed--;
        }
        if (matches.isEmpty() && allowed > 1) rows.addItem(new Row.Builder().setTitle(located ? "לא נמצאו תחנות בטווח 50 ק״מ" : "אין מיקום עדכני או תחנות ביומן")
                .addText("אפשר לחפש בקטלוג התחנות הארצי.").build());
        int count = Math.min(matches.size(), allowed - 1);
        for (int i = 0; i < count; i++) {
            CarStations.Match match = matches.get(i);
            CarStations.Station station = match.station();
            String detail = Double.isFinite(match.meters()) ? String.format(Locale.forLanguageTag("he-IL"),
                    "%.1f ק״מ בקו אווירי", match.meters() / 1000) : "מהיומן שלך";
            if (!station.paid().isEmpty()) detail += " · " + station.paid();
            rows.addItem(new Row.Builder().setTitle(station.name()).addText(detail)
                    .setImage(CarBitmapIconFactory.logo(getCarContext(),station), Row.IMAGE_TYPE_SMALL).setBrowsable(true)
                    .setOnClickListener(() -> showStation(station)).build());
        }
        return list(located ? "תחנות באזור" : "תחנות מהיומן", rows);
    }

    private Template search(JSONObject data) {
        int maximum = limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        ItemList.Builder rows = new ItemList.Builder().setNoItemsMessage(searchText.trim().isEmpty()
                ? "אפשר לחפש גם בלי מיקום." : "לא נמצאו תחנות שמתאימות לחיפוש.");
        List<CarStations.Station> directory = catalog == null ? Collections.emptyList() : catalog;
        List<CarStations.Station> history = CarStations.history(data.optJSONArray("stations"));
        displayedSearchHistory = history;
        boolean suggestions = searchText.trim().isEmpty();
        List<CarStations.Station> matches;
        if (suggestions) {
            matches = new ArrayList<>();
            List<CarStations.Match> recent = CarStations.rank(directory, history, null, null);
            for (int i = 0; i < Math.min(Math.min(3, maximum), recent.size()); i++) matches.add(recent.get(i).station());
        } else {
            matches = CarStations.search(directory, history, searchText, maximum);
        }
        for (CarStations.Station station : matches) {
            var row=new Row.Builder().setTitle(station.name()).setBrowsable(true)
                    .setImage(CarBitmapIconFactory.logo(getCarContext(),station),Row.IMAGE_TYPE_SMALL)
                    .setOnClickListener(() -> showStation(station));
            String detail=suggestions ? "מהיומן שלך" : station.address();
            if (!detail.isEmpty()) row.addText(detail);
            if (!station.paid().isEmpty()) row.addText(station.paid());
            rows.addItem(row.build());
        }
        SearchTemplate.Builder template = new SearchTemplate.Builder(new SearchTemplate.SearchCallback() {
            @Override public void onSearchTextChanged(@NonNull String value) {
                if (!value.equals(searchText)) { searchText = value; invalidate(); }
            }
            @Override public void onSearchSubmitted(@NonNull String value) { onSearchTextChanged(value); }
        }).setHeaderAction(Action.BACK).setSearchHint("שם התחנה, רשת או כתובת")
                .setInitialSearchText(searchText).setShowKeyboardByDefault(true);
        return loadingCatalog && matches.isEmpty() ? template.setLoading(true).build() : template.setItemList(rows.build()).build();
    }

    private static final int[] VOLUMES={20,30,40,50};
    private int volumeIndex=2;
    static String recordedEstimate(CarStations.Station station, int liters) {
        Double price=station.lastPricePerLiter();
        if(price==null || !Double.isFinite(price) || price<0 || price>1000 || liters<20 || liters>50
                || station.lastPriceDate().isBlank()) return "";
        return String.format(Locale.forLanguageTag("he-IL"),"%d ליטר · %.2f\u202f₪ לפי %s",liters,price*liters,station.lastPriceDate());
    }
    private String stationEstimate(JSONObject data, CarStations.Station station) {
        int liters=VOLUMES[volumeIndex];
        String estimate=recordedEstimate(station,liters);
        if(!estimate.isEmpty()) return estimate;
        // Older snapshots contain an explicit 40 L estimate only; never scale
        // formatted price strings or pretend they represent today's price.
        if(liters!=40) return "";
        JSONArray entries = data.optJSONArray("stations");
        for (int i = 0; entries != null && i < entries.length(); i++) {
            JSONObject item = entries.optJSONObject(i);
            if (item != null && !station.id().isEmpty() && station.id().equals(item.optString("id")))
                return item.optString("estimate");
        }
        return "";
    }

    private Template alternatives(JSONObject data) {
        if (!Objects.equals(selectedScope, data.optString("scope")))
            return message("השוואת תחנות", "הרכב הפעיל השתנה. בחרו תחנה מחדש.");
        boolean located = usableFix(120_000, 100);
        List<CarStations.Match> options = visibleStations(data, located);
        ItemList.Builder rows = new ItemList.Builder().setNoItemsMessage("אין תחנות נוספות עם מחיר מתועד.");
        int remaining = limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        var original = CarStations.find(catalog == null ? Collections.emptyList() : catalog,
                CarStations.history(data.optJSONArray("stations")), selectedKey);
        if (original != null && remaining > 1) {
            Row.Builder first = new Row.Builder().setTitle(original.name() + " · הבחירה שלי")
                    .addText(original.paid().isEmpty() ? "אין מחיר מתועד" : original.paid())
                    .setImage(CarBitmapIconFactory.logo(getCarContext(),original), Row.IMAGE_TYPE_SMALL);
            String amount = stationEstimate(data, original);
            if (!amount.isEmpty()) first.addText(amount);
            rows.addItem(first.setBrowsable(true).setOnClickListener(() -> showStation(original)).build());
            remaining--;
        }
        int before = remaining;
        for (var option : options) {
            CarStations.Station other = option.station();
            if (other.key().equals(selectedKey) || other.paid().isEmpty()) continue;
            if (remaining <= 0) break;
            remaining--;
            String distance = Double.isFinite(option.meters()) ? String.format(Locale.forLanguageTag("he-IL"),
                    " · %.1f ק״מ בקו אווירי", option.meters() / 1000) : "";
            String estimate = stationEstimate(data, other);
            Row.Builder row = new Row.Builder().setTitle(other.name() + distance).addText(other.paid())
                    .setImage(icon(R.drawable.ic_car_price), Row.IMAGE_TYPE_SMALL);
            if (!estimate.isEmpty()) row.addText(estimate);
            if (getScreenManager().getStackSize() < 5)
                row.setOnClickListener(() -> showStation(other)).setBrowsable(true);
            rows.addItem(row.build());
        }
        if (before == remaining && remaining > 0) rows.addItem(new Row.Builder()
                .setTitle("אין תחנות נוספות עם מחיר מתועד באזור").build());
        ItemList comparison=rows.build();
        if(getCarContext().getCarAppApiLevel()>=9 && (original!=null && !recordedEstimate(original,40).isEmpty()
                || options.stream().anyMatch(option -> !recordedEstimate(option.station(),40).isEmpty()))) {
            var section=new RowSection.Builder().setTitle("מחירים ששולמו בעבר");
            for(Item item:comparison.getItems()) section.addItem((Row)item);
            return new SectionedItemTemplate.Builder()
                    .addSection(Brand.chips(List.of("20 ל׳","30 ל׳","40 ל׳","50 ל׳"),volumeIndex,index -> {
                        if(volumeIndex!=index) { volumeIndex=index; invalidate(); }
                    }))
                    .addSection(section.build())
                    .setHeader(new Header.Builder().setTitle("השוואת תחנות").setStartHeaderAction(Action.BACK).build())
                    .build();
        }
        return new ListTemplate.Builder().setTitle("השוואת תחנות · מהיומן").setHeaderAction(Action.BACK)
                .setSingleList(comparison).build();
    }

    private Template station(JSONObject data) {
        if (!selectedScope.equals(data.optString("scope"))) return message("פרטי תחנה","בחירת הרכב השתנתה.");
        CarStations.Station station = CarStations.find(catalog == null ? Collections.emptyList() : catalog,
                CarStations.history(data.optJSONArray("stations")), selectedKey);
        if (station == null) return message("פרטי תחנה", "פרטי התחנה אינם זמינים כרגע.");
        Pane.Builder pane = new Pane.Builder();
        if (getCarContext().getCarAppApiLevel() >= 4) pane.setImage(CarBitmapIconFactory.logo(getCarContext(),station));
        String distance = usableFix(120_000, 100) ? String.format(Locale.forLanguageTag("he-IL"),
                "%.1f ק״מ בקו אווירי", CarStations.metersFrom(fix.getLatitude(), fix.getLongitude(), station) / 1000)
                : "אין מיקום עדכני למדידת המרחק";
        pane.addRow(new Row.Builder().setTitle("מרחק לתחנה").addText(distance).build());
        if (!station.address().isEmpty()) pane.addRow(new Row.Builder().setTitle("כתובת").addText(station.address()).build());
        pane.addRow(new Row.Builder().setTitle("מחיר מהיומן שלי").addText(station.paid().isEmpty()
                ? "אין מחיר מתועד לתחנה הזאת" : station.paid()).build());
        String estimate = stationEstimate(data, station);
        if (!estimate.isEmpty() && limit(ConstraintManager.CONTENT_LIMIT_TYPE_PANE) > (station.address().isEmpty() ? 2 : 3))
            pane.addRow(new Row.Builder().setTitle("לפי המחיר המתועד").addText(estimate).build());
        pane.addAction(new Action.Builder().setTitle("ניווט לתחנה").setBackgroundColor(CarColor.PRIMARY).setOnClickListener(() -> navigate(station)).build());
        if (getScreenManager().getStackSize() <= 3 && CarStations.rank(catalog==null ? Collections.emptyList() : catalog,
                CarStations.history(data.optJSONArray("stations")),null,null).stream()
                .anyMatch(m -> !m.station().key().equals(selectedKey) && !m.station().paid().isEmpty()))
            pane.addAction(new Action.Builder().setTitle("השוואת תחנות")
                    .setOnClickListener(() -> getScreenManager().push(new StationCarScreen(getCarContext(),Page.ALTERNATIVES,selectedKey,alerts))).build());
        return new PaneTemplate.Builder(pane.build()).setTitle(station.name()).setHeaderAction(Action.BACK).build();
    }

    @NonNull @Override public Template onGetTemplate() {
        JSONObject data = CarDashboardPlugin.dashboard(getCarContext());
        return switch (page) {
            case HOME -> home(data);
            case MAP -> map(data);
            case STATIONS -> stations(data);
            case SEARCH -> search(data);
            case STATION -> station(data);
            case ALTERNATIVES -> alternatives(data);
            case RANGE -> tank(data);
            case MEASUREMENT -> message("מדידת נסיעות",
                    "כשהמדידה פעילה, הטלפון מודד מרחק בעזרת GPS מהחיבור לרכב עד הניתוק. "
                    + "המרחק עוזר להעריך כמה דלק נשאר ומה טווח הנסיעה. "
                    + "זמן ומרחק נשמרים בטלפון עד 90 יום, בלי המסלול. אפשר לכבות בהגדרות Android Auto בטנק מלא.");
            case PARKED -> parked(data);
            case FUEL_HISTORY -> fuelHistoryPage(data);
        };
    }
}
