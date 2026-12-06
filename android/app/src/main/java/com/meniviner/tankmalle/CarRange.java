package com.meniviner.tankmalle;

/** Project only the same local day; the next day needs a fresh fitted snapshot. */
final class CarRange {
    record Projection(double liters, double kmToReserve) {}
    static Projection project(double liters, double rate, double reserve, double dailyKm, double dayKm,
                              double coverage, double gps, long from, long dayStart, long dayEnd, long now) {
        double routine = dailyKm * Math.max(0, now - from) / (dayEnd - dayStart);
        double km = gps <= 0 ? routine : coverage > 0 ? gps / coverage : Math.max(routine, gps);
        double left = Math.max(0, liters - Math.max(0, km - dayKm) * rate);
        return new Projection(left, Math.max(0, (left - reserve) / rate));
    }
}
