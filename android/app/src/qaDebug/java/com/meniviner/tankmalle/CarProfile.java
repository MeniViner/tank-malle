package com.meniviner.tankmalle;

import androidx.car.app.CarContext;
import androidx.car.app.ScreenManager;
import androidx.car.app.model.ParkedOnlyOnClickListener;
import androidx.car.app.model.Row;
import java.util.List;
import java.util.WeakHashMap;

/** Only qaDebug has this implementation or the packaged example. Main-thread callbacks only. */
final class CarProfile {
    private static final WeakHashMap<CarContext, Object> sessions = new WeakHashMap<>();

    static boolean rangeEnabled() { return true; }

    static void addDemoEntry(CarContext context, List<Row> rows) {
        if (!supported(context)) return;
        Object session = sessions.computeIfAbsent(context, ignored -> new Object());
        boolean he = CarDemoText.hebrew(context);
        rows.add(new Row.Builder().setTitle(he ? "רכב לדוגמה" : "Demo vehicle")
                .addText(he ? "בחניה בלבד · נתונים להמחשה" : "Parked only · Fictional data")
                .setOnClickListener(ParkedOnlyOnClickListener.create(() -> {
                    ScreenManager manager = context.getCarService(ScreenManager.class);
                    if (valid(context, session) && manager.getStackSize() == 1)
                        manager.push(new CarDemoScreen(context, session));
                })).build());
    }

    private static boolean supported(CarContext context) {
        // Only LongMessageTemplate has a host-protected message body for this use case.
        try { return context.getCarAppApiLevel() >= 2; }
        catch (IllegalStateException noHandshake) { return false; }
    }

    static boolean valid(CarContext context, Object session) {
        return session != null && session == sessions.get(context) && supported(context);
    }

    static void onReconnect(CarContext context) {
        sessions.remove(context);
        ScreenManager manager = context.getCarService(ScreenManager.class);
        if (manager.getStackSize() > 0 && manager.getTop() instanceof CarDemoScreen)
            manager.popToRoot();
    }

    private CarProfile() {}
}
