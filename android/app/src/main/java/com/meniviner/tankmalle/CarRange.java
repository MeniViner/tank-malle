package com.meniviner.tankmalle;

/** Project from the unclamped phone balance for the same civil day. */
final class CarRange {
    record Projection(double liters, double kmToReserve) {}
    static Projection project(double rawLiters, double capacity, double rate, double reserve, double dailyKm,
                              double dayKm, double coverage, double gps, boolean incomplete,
                              long from, long dayStart, long dayEnd, long now) {
        if (!(capacity > 0 && rate > 0 && reserve >= 0 && reserve < capacity)
                || !Double.isFinite(capacity + rate) || dayEnd <= dayStart || now < dayStart || now > dayEnd
                || dailyKm < 0 || dayKm < 0 || gps < 0) return null;
        double routine = dailyKm * Math.max(0, now - from) / (dayEnd - dayStart);
        double km = routine;
        if (gps > 0) {
            if (coverage > 0 && !incomplete) {
                double corrected = gps / coverage;
                km = corrected >= routine ? corrected : (routine + corrected) / 2;
            } else km = Math.max(routine, gps);
        }
        double raw = rawLiters - (km - dayKm) * rate;
        if (!Double.isFinite(raw) || raw <= -.1 * capacity) return null;
        double left = Math.max(0, Math.min(capacity, raw));
        return new Projection(left, Math.max(0, (left - reserve) / rate));
    }
}
