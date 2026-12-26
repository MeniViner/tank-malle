package com.meniviner.tankmalle;

import androidx.car.app.CarContext;
import androidx.car.app.model.Row;
import java.util.List;

final class CarProfile {
    static boolean rangeEnabled() { return false; }
    static void addDemoEntry(CarContext c, List<Row> rows) {}
    static void onReconnect(CarContext c) {}
}
