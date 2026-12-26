package com.meniviner.tankmalle;

import androidx.car.app.CarContext;
import androidx.car.app.hardware.CarHardwareManager;
import androidx.car.app.hardware.common.*;
import androidx.car.app.hardware.info.*;
import androidx.core.content.ContextCompat;

/** Per-subscription timestamps use elapsedRealtime, not wall time or callback arrival. */
final class CarReadings {
    private int generation;
    private CarInfo info;
    private OnCarDataAvailableListener<EnergyLevel> energy;
    record Sample(float value, long time) {
        boolean fresh(long elapsed) { return time > 0 && elapsed >= time && elapsed - time < 120_000; }
    }
    Sample fuel, rangeMeters;
    private static Sample read(CarValue<Float> value, Sample prior, boolean percent) {
        if (value == null || value.getStatus() != CarValue.STATUS_SUCCESS) return null;
        long timestamp = value.getTimestampMillis();
        if (prior != null && timestamp < prior.time()) return prior;
        Float n = value.getValue();
        if (n == null || !Float.isFinite(n) || n < 0 || (percent ? n > 100 : n == 0)) return null;
        return new Sample(n,timestamp);
    }
    void updateEnergy(EnergyLevel e) {
        fuel = read(e.getFuelPercent(), fuel, true);
        rangeMeters = read(e.getRangeRemainingMeters(), rangeMeters, false);
    }
    void start(CarContext context, Runnable refresh) {
        stop();
        int current = ++generation;
        try {
            if (context.getCarAppApiLevel() < 3) return;
            info = context.getCarService(CarHardwareManager.class).getCarInfo();
            energy = e -> {
                if (current != generation) return;
                updateEnergy(e);
                refresh.run();
            };
            info.addEnergyLevelListener(ContextCompat.getMainExecutor(context),energy);
        } catch (RuntimeException unavailable) { stop(); }
    }
    void stop() {
        generation++;
        try { if (energy != null && info != null) info.removeEnergyLevelListener(energy); }
        catch (RuntimeException ignored) {}
        energy = null;
        info = null;
        fuel = rangeMeters = null;
    }
}
