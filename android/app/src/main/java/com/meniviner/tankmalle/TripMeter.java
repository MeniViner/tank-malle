package com.meniviner.tankmalle;

/** Coordinates and a single unconfirmed leg live in memory only. */
final class TripMeter {
    record Fix(long time, long elapsed, double lat, double lon, double accuracy, double speed) {}
    record Segment(long start, long end, double km) {}
    static final long MAX_INTERVAL = 90_000;
    private Fix last, pendingStart;
    private double pendingMeters;
    private long supportedElapsed = -1;

    void reset() {
        last = pendingStart = null;
        supportedElapsed = -1;
    }
    boolean supports(Fix fix) { return supportedElapsed == fix.elapsed; }

    static boolean credible(Fix fix) {
        return Double.isFinite(fix.lat) && Math.abs(fix.lat) <= 90 && Double.isFinite(fix.lon)
                && Math.abs(fix.lon) <= 180 && fix.accuracy > 0 && fix.accuracy <= 35;
    }
    private static double meters(Fix a, Fix b) {
        double lat = Math.toRadians(b.lat - a.lat), lon = Math.toRadians(b.lon - a.lon);
        double h = Math.pow(Math.sin(lat / 2), 2) + Math.cos(Math.toRadians(a.lat))
                * Math.cos(Math.toRadians(b.lat)) * Math.pow(Math.sin(lon / 2), 2);
        return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
    }
    Segment accept(Fix fix) {
        if (!credible(fix)) { reset(); return null; }
        Fix previous = last;
        long dt = previous == null ? 0 : fix.elapsed - previous.elapsed;
        if (previous != null && dt <= 0) return null;
        if (previous == null || dt > MAX_INTERVAL || fix.time <= previous.time
                || Math.abs(fix.time - previous.time - dt) > 2_000) {
            last = fix;
            supportedElapsed = fix.elapsed;
            pendingStart = null;
            return null;
        }
        double length = meters(previous,fix);
        if (length * 3600 / dt > 220) return null;
        supportedElapsed = fix.elapsed;
        boolean speeds = previous.speed >= 0 && fix.speed >= 0;
        if (speeds && fix.speed < 0.8 && previous.speed < 0.8) {
            last = fix;
            pendingStart = null;
            return null;
        }
        if (length < Math.max(8, Math.hypot(previous.accuracy, fix.accuracy))) return null;
        last = fix;
        if (pendingStart != null) {
            Fix start = pendingStart;
            double both = pendingMeters + length;
            pendingStart = null;
            // A right-angle turn can still show progress. A parked cluster of small fixes cannot.
            double progress = meters(start,fix);
            if (fix.elapsed - start.elapsed <= 2 * MAX_INTERVAL && progress >= .65 * both) {
                if (speeds || progress >= Math.max(35,2*Math.hypot(start.accuracy,fix.accuracy)))
                    return new Segment(start.time,fix.time,both/1000);
                pendingStart = start;
                pendingMeters = both;
                return null;
            }
        }
        if (speeds) return new Segment(previous.time,fix.time,length/1000);
        // A speedless position change needs a second coherent leg. Discard an unconfirmed tail.
        pendingStart = previous;
        pendingMeters = length;
        return null;
    }
}
