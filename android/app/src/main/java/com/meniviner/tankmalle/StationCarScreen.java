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
import androidx.core.location.LocationManagerCompat;
import androidx.lifecycle.*;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.*;

final class StationCarScreen extends Screen implements DefaultLifecycleObserver, LocationListener {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static volatile List<CarStations.Station> catalog;
    enum Page { HOME, STATIONS, SEARCH, MAP, STATION, VEHICLE, RANGE, CARE, JOURNAL, PARKED }
    private final String selectedKey;
    private boolean listening;
    private List<CarStations.Match> displayedStations;
    private String displayedScope;
    private boolean mapWasShown;
    private boolean displayedLocated;
    private boolean waitForMapRetry;
    private boolean retryRequested;
    private CancellationSignal pendingMapFix;
    private String previousMapState;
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
        this(context, page, null);
    }
    private StationCarScreen(CarContext context, Page page, String selectedKey) {
        super(context);
        this.selectedKey = selectedKey;
        this.page = page;
        prefs = CarDashboardPlugin.state(context);
        gps = (LocationManager)context.getSystemService(Context.LOCATION_SERVICE);
        getLifecycle().addObserver(this);
    }

    private void refreshDashboard() {
        if (!visible) return;
        if (page == Page.SEARCH) {
            JSONObject data = CarDashboardPlugin.dashboard(getCarContext());
            if (CarStations.history(data.optJSONArray("stations")).equals(displayedSearchHistory)) return;
        }
        invalidate();
    }

    @Override public void onStart(@NonNull LifecycleOwner owner) {
        visible = true;
        if (page == Page.HOME) {
            CarDashboardPlugin.record(getCarContext(),"shown");
            CarEntryReminders.onEntry(getCarContext());
        } else if (page == Page.VEHICLE) {
            CarDashboardPlugin.record(getCarContext(),"vehicleShown");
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
        if (page == Page.SEARCH) return;
        handler.postDelayed(tick,30_000);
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
    @Override public void onLocationChanged(@NonNull Location value) { fix = value; invalidate(); }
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
    private void markStop(JSONObject data, String kind, CarStations.Station suggested) {
        CarContext context = getCarContext();
        CarStations.Station current = stationAtPump(data);
        if (suggested != null && (current == null || !suggested.key().equals(current.key()))) {
            CarToast.makeText(context, "המיקום השתנה. אפשר לבחור רישום בעצירה.", CarToast.LENGTH_LONG).show();
            invalidate();
            return;
        }
        boolean saved = ParkedStops.mark(context, data.optString("scope"), kind, current, usableFix(60_000, 40) ? fix : null, System.currentTimeMillis());
        String text = saved ? "העצירה נשמרה. בחניה משלימים את הפרטים באפליקציה." : "יש לפתוח את האפליקציה בחניה ולבדוק את הטיוטות.";
        CarToast.makeText(context, text, CarToast.LENGTH_LONG).show();
    }
    private void navigate(CarStations.Station s) {
        Uri destination = Uri.parse("geo:" + s.lat() + "," + s.lon());
        try { getCarContext().startCarApp(new Intent(CarContext.ACTION_NAVIGATE, destination));
            CarDashboardPlugin.record(getCarContext(),"navigated"); }
        catch (RuntimeException unavailable) { CarToast.makeText(getCarContext(),"אין יישום ניווט זמין",CarToast.LENGTH_SHORT).show(); }
    }
    private record FuelRange(String shortText, String detail) {}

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
        return new FuelRange("כ־" + Math.round(km) + " ק״מ לרזרבה", prefix + "כ־" + Math.round(liters) + " ל׳ · " + distance + " · " + source);
    }
    private void open(Page next) {
        getScreenManager().push(new StationCarScreen(getCarContext(), next));
    }

    private void showStation(CarStations.Station station) {
        getScreenManager().push(new StationCarScreen(getCarContext(), Page.STATION, station.key()));
    }

    private int limit(int type) {
        CarContext context = getCarContext();
        if (context.getCarAppApiLevel() < 2) return 6;
        int allowed = context.getCarService(ConstraintManager.class).getContentLimit(type);
        return Math.min(12, Math.max(0, allowed));
    }

    private GridItem tile(int resource, String title, String text, OnClickListener click) {
        CarIcon icon = new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), resource)).build();
        return new GridItem.Builder().setImage(icon, GridItem.IMAGE_TYPE_LARGE)
                .setTitle(title).setText(text).setOnClickListener(click).build();
    }

    private Template home(JSONObject data) {
        ItemList.Builder tiles = new ItemList.Builder();
        List<CarStations.Match> matches = nearby(data,120_000,100);
        String first = !usableFix(120_000, 100) ? "ממתין למיקום" :
                matches.isEmpty() ? "תחנות לפי המיקום" : matches.get(0).station().name();
        tiles.addItem(tile(R.drawable.ic_car_map, "מפת תחנות", first, () -> open(Page.MAP)));
        tiles.addItem(tile(R.drawable.ic_car_pump, "תחנות", "חיפוש ויומן", () -> open(Page.STATIONS)));
        String vehicle = data.optString("name");
        FuelRange estimate = range(data, System.currentTimeMillis());
        String brief = estimate != null ? estimate.shortText() : vehicle.isEmpty() ? "טווח ותזכורות" : vehicle;
        tiles.addItem(tile(R.drawable.ic_car_vehicle, "הרכב שלי", brief, () -> open(Page.VEHICLE)));
        tiles.addItem(tile(R.drawable.ic_car_journal, "רישום בעצירה", "טיוטה חדשה",
                ParkedOnlyOnClickListener.create(() -> open(Page.PARKED))));
        Action search = new Action.Builder().setTitle("חיפוש תחנה")
                .setIcon(new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), R.drawable.ic_car_search)).build())
                .setOnClickListener(() -> open(Page.SEARCH)).build();
        GridTemplate.Builder grid = new GridTemplate.Builder().setTitle("בית הרכב").setHeaderAction(Action.APP_ICON)
                .setActionStrip(new ActionStrip.Builder().addAction(search).build())
                .setSingleList(tiles.build());
        if (getCarContext().getCarAppApiLevel() >= 8) grid.setItemSize(GridTemplate.ITEM_SIZE_LARGE);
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

    private Template vehicle(JSONObject data) {
        long now = System.currentTimeMillis();
        ItemList.Builder rows = new ItemList.Builder();
        FuelRange estimate = range(data, now);
        rows.addItem(link("דלק וטווח נסיעה", estimate == null ? "מצב האומדן" : estimate.detail(), () -> open(Page.RANGE)));
        JSONArray reminders = CarEntryReminders.rows(data, now);
        String care = reminders != null && reminders.optJSONObject(0) != null
                ? reminders.optJSONObject(0).optString("title") : "תזכורות להיום";
        rows.addItem(link("טיפולים ותזכורות", care, () -> open(Page.CARE)));
        rows.addItem(link("יומן תדלוקים", "קבלות אחרונות · בחניה",
                ParkedOnlyOnClickListener.create(() -> open(Page.JOURNAL))));
        return list("הרכב שלי", rows);
    }

    private Template tank(JSONObject data) {
        FuelRange estimate = range(data, System.currentTimeMillis());
        ItemList.Builder rows = new ItemList.Builder();
        rows.addItem(new Row.Builder().setTitle("טווח עד הרזרבה").addText(estimate == null
                ? "אין אומדן עדכני. בחניה אפשר לעדכן את התדלוק בטלפון." : estimate.detail()).build());
        JSONObject last = recentConsumption(data);
        if (last != null) rows.addItem(new Row.Builder().setTitle("צריכה בתדלוק האחרון").addText(last.optString("text")).build());
        return list("דלק וטווח נסיעה", rows);
    }

    private JSONObject recentConsumption(JSONObject data) {
        JSONObject last = data.optJSONObject("lastResult");
        long now = System.currentTimeMillis();
        return last != null && now >= last.optLong("at") && now - last.optLong("at") <= 86_400_000 ? last : null;
    }

    private Template records(JSONObject data, boolean reminders) {
        String title = reminders ? "טיפולים ותזכורות" : "יומן תדלוקים";
        JSONArray items = reminders ? CarEntryReminders.rows(data, System.currentTimeMillis()) : data.optJSONArray("receipts");
        String empty = items == null ? "בחניה אפשר לפתוח את טנק מלא בטלפון כדי לעדכן את נתוני הרכב."
                : reminders ? "אין תזכורות להיום." : "עדיין אין תדלוקים ביומן הרכב.";
        ItemList.Builder rows = new ItemList.Builder().setNoItemsMessage(empty);
        int count = items == null ? 0 : Math.min(items.length(), limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST));
        for (int i = 0; i < count; i++) {
            JSONObject item = items.optJSONObject(i);
            if (item != null) rows.addItem(new Row.Builder().setTitle(item.optString("title")).addText(item.optString("body")).build());
        }
        return list(title, rows);
    }

    private Template parked(JSONObject data) {
        if (data.optString("scope").isEmpty()) return message("רישום בעצירה", "בחניה, פותחים את טנק מלא בטלפון ובוחרים רכב.");
        ItemList.Builder rows = new ItemList.Builder();
        CarStations.Station pump = stationAtPump(data);
        String[] labels = { "סימון תדלוק", "סימון הוצאה", "סימון תקלה" };
        String[] kinds = { "fillup", "expense", "issue" };
        for (int i = 0; i < labels.length; i++) {
            String kind = kinds[i];
            CarStations.Station suggested = i == 0 ? pump : null;
            Row.Builder row = new Row.Builder().setTitle(labels[i]);
            row.addText(suggested != null ? suggested.name() + " · השלמה בטלפון" : "שמירת טיוטה להשלמה בטלפון");
            rows.addItem(row.setOnClickListener(ParkedOnlyOnClickListener.create(() -> {
                JSONObject current = CarDashboardPlugin.dashboard(getCarContext());
                if (data.optString("scope").equals(current.optString("scope"))) markStop(current, kind, suggested);
                else invalidate();
            })).build());
        }
        JSONObject last = recentConsumption(data);
        if (last != null) rows.addItem(new Row.Builder().setTitle("הצריכה בתדלוק האחרון").addText(last.optString("text")).build());
        return list("רישום בעצירה", rows);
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

    private void retryMapLocation() {
        android.util.Log.i("TankMalleCar", "map action=retry");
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

    private Template map(JSONObject data) {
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
                    .addAction(new Action.Builder().setTitle("לרשימת התחנות").setOnClickListener(() -> {
                        android.util.Log.i("TankMalleCar", "map action=stations");
                        open(Page.STATIONS);
                    }).build()).build();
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
                    .addAction(new Action.Builder().setTitle("לרשימת התחנות").setOnClickListener(() -> open(Page.STATIONS)).build()).build();
        }
        // Pins already carry positions. Do not ask the projection host to start a second
        // location subscription: its fused provider can be missing even when GPS is available.
        Template template = CarStationMap.build(matches, count, true, this::showStation,
                getCarContext().getCarAppApiLevel() >= 5 ? () -> { displayedStations = null; invalidate(); } : null);
        if (!mapWasShown) {
            CarDashboardPlugin.record(getCarContext(), "mapShown");
            mapWasShown = true;
        }
        return template;
    }

    private Template stations(JSONObject data) {
        boolean located = usableFix(120_000, 100);
        if (catalog == null && loadingCatalog && located)
            return new ListTemplate.Builder().setTitle("תחנות באזור").setHeaderAction(Action.BACK).setLoading(true).build();
        List<CarStations.Match> matches = visibleStations(data, located);
        ItemList.Builder rows = new ItemList.Builder();
        int allowed = limit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        if (allowed > 0) rows.addItem(link("חיפוש תחנה", "שם התחנה, הרשת או הכתובת", () -> open(Page.SEARCH)));
        if (matches.isEmpty() && allowed > 1) rows.addItem(new Row.Builder().setTitle(located ? "לא נמצאו תחנות בטווח 50 ק״מ" : "אין מיקום עדכני או תחנות ביומן")
                .addText("אפשר לחפש בקטלוג התחנות הארצי.").build());
        int count = Math.min(matches.size(), allowed - 1);
        for (int i = 0; i < count; i++) {
            CarStations.Match match = matches.get(i);
            CarStations.Station station = match.station();
            String detail = Double.isFinite(match.meters()) ? String.format(Locale.forLanguageTag("he-IL"),
                    "%.1f ק״מ בקו אווירי", match.meters() / 1000) : "מהיומן שלך";
            if (!station.paid().isEmpty()) detail += " · " + station.paid();
            rows.addItem(link(station.name(), detail, () -> showStation(station)));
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
        for (CarStations.Station station : matches)
            rows.addItem(link(station.name(), suggestions ? "מהיומן שלך" : station.address(), () -> showStation(station)));
        SearchTemplate.Builder template = new SearchTemplate.Builder(new SearchTemplate.SearchCallback() {
            @Override public void onSearchTextChanged(@NonNull String value) {
                if (!value.equals(searchText)) { searchText = value; invalidate(); }
            }
            @Override public void onSearchSubmitted(@NonNull String value) { onSearchTextChanged(value); }
        }).setHeaderAction(Action.BACK).setSearchHint("שם התחנה, רשת או כתובת")
                .setInitialSearchText(searchText).setShowKeyboardByDefault(true);
        return loadingCatalog && matches.isEmpty() ? template.setLoading(true).build() : template.setItemList(rows.build()).build();
    }

    private Template station(JSONObject data) {
        CarStations.Station station = CarStations.find(catalog == null ? Collections.emptyList() : catalog,
                CarStations.history(data.optJSONArray("stations")), selectedKey);
        if (station == null) return message("פרטי תחנה", "פרטי התחנה אינם זמינים כרגע.");
        Pane.Builder pane = new Pane.Builder();
        String distance = usableFix(120_000, 100) ? String.format(Locale.forLanguageTag("he-IL"),
                "%.1f ק״מ בקו אווירי", CarStations.metersFrom(fix.getLatitude(), fix.getLongitude(), station) / 1000)
                : "אין מיקום עדכני למדידת המרחק";
        pane.addRow(new Row.Builder().setTitle("מרחק לתחנה").addText(distance).build());
        if (!station.address().isEmpty()) pane.addRow(new Row.Builder().setTitle("כתובת").addText(station.address()).build());
        pane.addRow(new Row.Builder().setTitle("מחיר מהיומן שלי").addText(station.paid().isEmpty()
                ? "אין מחיר מתועד לתחנה הזאת" : station.paid()).build());
        pane.addAction(new Action.Builder().setTitle("ניווט לתחנה").setOnClickListener(() -> navigate(station)).build());
        return new PaneTemplate.Builder(pane.build()).setTitle(station.name()).setHeaderAction(Action.BACK).build();
    }

    @NonNull @Override public Template onGetTemplate() {
        JSONObject data = CarDashboardPlugin.dashboard(getCarContext());
        return switch (page) {
            case HOME -> home(data);
            case MAP -> {
                Template next = map(data);
                String state = next.getClass().getSimpleName() + " api=" + getCarContext().getCarAppApiLevel()
                        + " permission=" + hasLocationPermission() + " freshFix=" + usableFix(120_000, 100);
                if (!state.equals(previousMapState)) {
                    android.util.Log.i("TankMalleCar", "map " + state);
                    previousMapState = state;
                }
                yield next;
            }
            case STATIONS -> stations(data);
            case SEARCH -> search(data);
            case STATION -> station(data);
            case VEHICLE -> vehicle(data);
            case RANGE -> tank(data);
            case CARE -> records(data, true);
            case JOURNAL -> records(data, false);
            case PARKED -> parked(data);
        };
    }
}
