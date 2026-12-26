package com.meniviner.tankmalle;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.constraints.ConstraintManager;
import androidx.car.app.model.*;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import com.meniviner.tankmalle.CarDemoText.Page;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * qaDebug only. The host disables parked-only clicks and also hides the body of
 * LongMessageTemplate while driving. Never move data into a header, row, tab or
 * action. TabContents cannot contain a LongMessageTemplate on the pinned library.
 */
@androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
final class CarDemoScreen extends Screen implements DefaultLifecycleObserver {
    private final Object session;
    private final CarDemoText text;
    private final boolean detail;
    private JSONObject snapshot;
    private Page page;
    private int period;
    private boolean closed;

    CarDemoScreen(CarContext context, Object session) {
        this(context, session, Page.VEHICLE, 0, false);
    }

    private CarDemoScreen(CarContext context, Object session, Page page, int period, boolean detail) {
        super(context);
        this.session = session;
        this.text = new CarDemoText(CarDemoText.hebrew(context));
        this.page = page;
        this.period = period;
        this.detail = detail;
        getLifecycle().addObserver(this);
        context.getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { stations(); }
        });
    }

    @Override public void onStop(@NonNull LifecycleOwner owner) {
        if (detail) {
            closed = true;
            snapshot = null;
        }
    }

    @Override public void onDestroy(@NonNull LifecycleOwner owner) {
        closed = true;
        snapshot = null;
    }

    private boolean active() {
        if (!CarProfile.valid(getCarContext(), session)) {
            closed = true;
            snapshot = null;
        }
        return !closed;
    }
    private boolean top() { return getScreenManager().getStackSize() > 0 && getScreenManager().getTop() == this; }
    private void stations() { if (top()) getScreenManager().popToRoot(); }
    private void range() {
        if (!top()) return;
        stations();
        CarRangeScreen.open(getCarContext());
    }

    private String rangeTitle() { return text.label("Fuel & Range", "דלק וטווח"); }
    private CarIcon icon(int id) {
        return new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), id)).build();
    }

    private ActionStrip shortcuts() {
        return new ActionStrip.Builder()
                .addAction(new Action.Builder().setTitle(text.title(Page.STATIONS))
                        .setOnClickListener(this::stations).build())
                .addAction(new Action.Builder().setIcon(icon(R.drawable.ic_demo_range))
                        .setOnClickListener(this::range).build()).build();
    }

    private int limit() {
        if (getCarContext().getCarAppApiLevel() < 2) return 0;
        try {
            return Math.min(12, Math.max(0, getCarContext().getCarService(ConstraintManager.class)
                    .getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST)));
        } catch (RuntimeException unsupported) { return 4; }
    }

    private Template unavailable() {
        return new MessageTemplate.Builder(text.label("Demo unavailable", "ההדגמה אינה זמינה"))
                .setHeaderAction(Action.BACK).setActionStrip(shortcuts()).build();
    }

    @NonNull @Override public Template onGetTemplate() {
        if (!active()) return unavailable();
        int cap = limit();
        if (cap < 2) return unavailable();
        if (detail) {
            try {
                if (snapshot == null) snapshot = CarDemoText.load(getCarContext());
                return report(cap);
            } catch (IOException | JSONException badFixture) {
                closed = true;
                snapshot = null;
                return unavailable();
            }
        }
        int api = getCarContext().getCarAppApiLevel();
        return api >= 6 ? tabs(api, cap) : legacy(cap);
    }

    private OnClickListener open(Page destination, int index) {
        return ParkedOnlyOnClickListener.create(() -> {
            if (top() && active())
                getScreenManager().push(new CarDemoScreen(getCarContext(), session, destination, index, true));
        });
    }

    private ListTemplate legacy(int cap) {
        ItemList.Builder rows = new ItemList.Builder();
        for (Page destination : new Page[]{Page.VEHICLE, Page.JOURNAL, Page.COST}) {
            if (destination.ordinal() >= cap) break;
            rows.addItem(new Row.Builder().setTitle(text.title(destination))
                    .addText(text.period(0)).setOnClickListener(open(destination, 0)).build());
        }
        return new ListTemplate.Builder().setTitle(text.label("Parked demo", "הדגמה בחניה"))
                .setSingleList(rows.build()).setHeaderAction(Action.BACK).setActionStrip(shortcuts()).build();
    }

    private Template tabs(int api, int cap) {
        TabTemplate.Builder tabs = new TabTemplate.Builder(new TabTemplate.TabCallback() {
            @Override public void onTabSelected(@NonNull String id) {
                if (!active() || !top()) return;
                for (Page target : Page.values()) {
                    if (!target.name().equals(id)) continue;
                    if (target == Page.STATIONS) stations();
                    else if (page != target) {
                        page = target;
                        invalidate();
                    }
                }
            }
        }).setHeaderAction(Action.APP_ICON);
        for (Page destination : Page.values()) {
            int image = switch (destination) {
                case VEHICLE -> R.drawable.ic_car_tab_vehicle;
                case JOURNAL -> R.drawable.ic_demo_log;
                case COST -> R.drawable.ic_demo_cost;
                case STATIONS -> R.drawable.ic_car_tab_pump;
            };
            tabs.addTab(new Tab.Builder().setContentId(destination.name()).setTitle(text.title(destination))
                    .setIcon(icon(image)).build());
        }
        if (api >= 9) {
            tabs.setStyle(new TabStyle.Builder().setShape(Shape.CORNER_MEDIUM)
                    .setSelectedBackgroundColor(CarColor.createCustom(0xFFFFD362, 0xFF644907))
                    .setTextColor(CarColor.createCustom(0xFF211D14, 0xFFFFF6DC)).build());
        }
        return tabs.setActiveTabContentId(page.name())
                .setTabContents(new TabContents.Builder(choices(api, cap)).build()).build();
    }

    private Template choices(int api, int cap) {
        int periods = Math.min(4, cap - 1);
        Row rangeRow = new Row.Builder().setTitle(rangeTitle()).setImage(icon(R.drawable.ic_car_gauge))
                .setOnClickListener(this::range).build();
        if (api >= 9) {
            CondensedSection.Builder items = new CondensedSection.Builder();
            for (int i = 0; i < periods; i++) {
                CarColor background = i == 0 ? CarColor.createCustom(0xFFFFE7A4, 0xFF4E3D19)
                        : CarColor.createCustom(0xFFFAF7F0, 0xFF292A2D);
                items.addItem(new CondensedItem.Builder().setTitle(text.period(i))
                        .setText(text.label("Parked only", "בחניה בלבד"))
                        .setStyle(new CondensedItemStyle.Builder().setShape(Shape.CORNER_MEDIUM)
                                .setBackground(new Background.Builder().setColor(background).build()).build())
                        .setOnClickListener(open(page, i)).build());
            }
            return new SectionedItemTemplate.Builder().addSection(items.build())
                    .addSection(new RowSection.Builder().addItem(rangeRow).build()).build();
        }
        ItemList.Builder list = new ItemList.Builder();
        RowSection.Builder section = new RowSection.Builder();
        for (int i = 0; i < periods; i++) {
            Row row = new Row.Builder().setTitle(text.period(i))
                    .addText(text.label("Parked only", "בחניה בלבד")).setOnClickListener(open(page, i)).build();
            if (api >= 8) section.addItem(row);
            else list.addItem(row);
        }
        if (api >= 8) return new SectionedItemTemplate.Builder()
                .addSection(section.addItem(rangeRow).build()).build();
        return new ListTemplate.Builder().setSingleList(list.addItem(rangeRow).build()).build();
    }

    private Action switchTo(String label, Page target, int index, int flags) {
        return new Action.Builder().setTitle(label).setFlags(flags)
                .setOnClickListener(ParkedOnlyOnClickListener.create(() -> {
                    if (!top() || !active()) return;
                    page = target;
                    period = index;
                    invalidate();
                })).build();
    }

    private LongMessageTemplate report(int cap) throws JSONException {
        Page next = switch (page) {
            case VEHICLE -> Page.JOURNAL;
            case JOURNAL -> Page.COST;
            default -> Page.VEHICLE;
        };
        int nextPeriod = (period + 1) % 4;
        return new LongMessageTemplate.Builder(text.report(snapshot, page, period, cap))
                .setTitle(text.title(page)).setHeaderAction(Action.BACK).setActionStrip(shortcuts())
                .addAction(switchTo(text.title(next), next, period, Action.FLAG_PRIMARY))
                .addAction(switchTo(text.period(nextPeriod), page, nextPeriod, 0)).build();
    }
}
