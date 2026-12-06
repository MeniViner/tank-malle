package com.meniviner.tankmalle;

/** A segment is accepted only between two credible fixes from the same projected session. */
final class TripMeter {
    record Fix(long time, long elapsed, double lat, double lon, double accuracy, double speed) {}
    record Segment(long start, long end, double km) {}
    static final long MAX_INTERVAL = 90_000;
    private Fix last;

    void reset() { last = null; }

    static boolean credible(Fix fix) {
        return Double.isFinite(fix.lat) && Math.abs(fix.lat) <= 90 && Double.isFinite(fix.lon)
                && Math.abs(fix.lon) <= 180 && fix.accuracy > 0 && fix.accuracy <= 35;
    }

    Segment accept(Fix fix) {
        if (!credible(fix)) {
            reset();
            return null;
        }
        Fix previous = last;
        if (previous == null) { last = fix; return null; }
        long dt = fix.elapsed - previous.elapsed;
        if (dt <= 0) return null;
        if (dt > MAX_INTERVAL || Math.abs(fix.time - previous.time - dt) > 2_000 || fix.time <= previous.time) {
            last = fix;
            return null;
        }
        double lat = Math.toRadians(fix.lat - previous.lat), lon = Math.toRadians(fix.lon - previous.lon);
        double h = Math.pow(Math.sin(lat / 2), 2) + Math.cos(Math.toRadians(previous.lat))
                * Math.cos(Math.toRadians(fix.lat)) * Math.pow(Math.sin(lon / 2), 2);
        double meters = 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
        if (meters * 3600 / dt > 220) return null; // Isolated teleport: wait for the next fix.
        if (fix.speed >= 0 && previous.speed >= 0 && fix.speed < 0.8 && previous.speed < 0.8) {
            last = fix;
            return null;
        }
        if (meters < Math.max(8, Math.hypot(previous.accuracy, fix.accuracy))) return null;
        last = fix;
        return new Segment(previous.time, fix.time, meters / 1000);
    }
}
