package com.meniviner.tankmalle;

/** Elapsed time binds queued fixes to one projection. Only a timed outage leaves memory. */
final class TripSession {
    private final TripMeter meter = new TripMeter();
    private boolean active;
    private long opened, lastSeen, lastGood, lastWall;

    boolean active() { return active; }
    void begin(long wall, long elapsed) {
        if (active) return;
        active = true;
        opened = lastGood = elapsed;
        lastSeen = elapsed - 1;
        lastWall = wall;
        meter.reset();
    }
    void resetFix() { meter.reset(); }

    private TripMeter.Segment missing(long wall, long elapsed) {
        long duration = elapsed - lastGood;
        if (duration <= TripMeter.MAX_INTERVAL || Math.abs(wall - lastWall - duration) > 2000) return null;
        return new TripMeter.Segment(lastWall, wall, 0);
    }
    TripMeter.Segment accept(TripMeter.Fix fix) {
        if (!active || fix.elapsed() < opened || fix.elapsed() <= lastSeen) return null;
        lastSeen = fix.elapsed();
        if (!TripMeter.credible(fix)) {
            meter.reset();
            return null;
        }
        TripMeter.Segment gap = missing(fix.time(), fix.elapsed());
        if (gap != null) meter.reset();
        TripMeter.Segment movement = meter.accept(fix);
        if (meter.supports(fix)) {
            lastGood = fix.elapsed();
            lastWall = fix.time();
        }
        return gap != null ? gap : movement;
    }
    TripMeter.Segment end(long wall, long elapsed) {
        if (!active) return null;
        active = false;
        meter.reset();
        return missing(wall, elapsed);
    }
}
