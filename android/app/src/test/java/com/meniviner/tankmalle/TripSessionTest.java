package com.meniviner.tankmalle;

import org.junit.Test;
import static org.junit.Assert.*;

public class TripSessionTest {
    private TripMeter.Fix fix(long time, double lat) { return new TripMeter.Fix(time+1000000, time, lat, 35, 3, 10); }

    @Test public void repeatedConnectKeepsWindowAndDelayedFixCannotCrossDisconnect() {
        TripSession s = new TripSession();
        s.begin(1001000,1000);
        assertNull(s.accept(fix(1000,31)));
        s.begin(1005000,5000);
        assertTrue(s.accept(fix(9000,31.0005)).km() > .05);
        assertNull(s.end(1010000,10000));
        assertNull(s.accept(fix(11000,31.002)));
        s.begin(1015000,15000);
        assertNull(s.accept(fix(12000,31.001)));
        assertNull(s.accept(fix(16000,31.002)));
        assertNull(s.accept(fix(15000,32)));
        assertTrue(s.accept(fix(24000,31.0025)).km() > .05);
    }
    @Test public void delayedFirstFixAndLostTailRecordGapsWithoutJoiningCoordinates() {
        TripSession s = new TripSession();
        s.begin(1001000,1000);
        assertEquals(new TripMeter.Segment(1001000,1100000,0),s.accept(fix(100000,31)));
        assertTrue(s.accept(fix(108000,31.0005)).km() > .05);
        s.resetFix();
        assertEquals(new TripMeter.Segment(1108000,1220000,0),s.end(1220000,220000));
        assertNull(s.end(1300000,300000));
    }
    @Test public void rejectedAccuracyDoesNotCountAsCoverageAndClockJumpCreatesNoDistance() {
        TripSession s = new TripSession();
        s.begin(1001000,1000);
        s.accept(fix(1000,31));
        s.accept(new TripMeter.Fix(1070000,70000,31,35,80,5));
        assertEquals(0,s.accept(fix(105000,31.001)).km(),0);
        assertNull(s.accept(new TripMeter.Fix(2000000,215000,32,35,3,5)));
        assertNull(s.end(2010000,225000));
    }
    @Test public void physicallyImpossibleFixesDoNotKeepTheCoverageClockAlive() {
        TripSession s = new TripSession();
        s.begin(1001000,1000); s.accept(fix(1000,31));
        assertNull(s.accept(fix(30000,55)));
        assertNull(s.accept(fix(60000,56)));
        assertEquals(new TripMeter.Segment(1001000,1120000,0),s.end(1120000,120000));
    }
}
