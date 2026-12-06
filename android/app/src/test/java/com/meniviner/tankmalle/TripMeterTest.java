package com.meniviner.tankmalle;

import org.junit.Test;
import static org.junit.Assert.*;

public class TripMeterTest {
    private final TripMeter meter = new TripMeter();
    private static TripMeter.Fix fix(int seconds, double east, double accuracy, double speed) {
        return new TripMeter.Fix(1000000L + seconds*1000L, seconds*1000L, 0, east, accuracy, speed);
    }
    @Test public void smoothDriveAndStationaryLight() {
        assertNull(meter.accept(fix(0, 0, 4, 8)));
        assertEquals(.1112, meter.accept(fix(10, .001, 5, 10)).km(), .001);
        assertNull(meter.accept(fix(20, .00101, 6, 0)));
        assertNull(meter.accept(fix(30, .00102, 6, 0)));
        assertNotNull(meter.accept(fix(40, .002, 5, 10)));
    }
    @Test public void idleJitterDoesNotBurnFuel() {
        for (int i=0;i<90;i++) assertNull(meter.accept(fix(i*10, i%2*.00025, 18, 0)));
    }
    @Test public void jumpStaleAndDuplicateCannotCreateDistance() {
        meter.accept(fix(0, 0, 5, 10));
        assertNull(meter.accept(fix(10, 1, 5, 10)));
        assertNotNull(meter.accept(fix(20, .002, 5, 10)));
        assertNull(meter.accept(fix(20, .003, 5, 10)));
        assertNull(meter.accept(fix(180, 1, 5, 10)));
    }
    @Test public void tunnelBadFixReconnectAndWallClockResetBaseline() {
        meter.accept(fix(0, 0, 5, 10));
        assertNull(meter.accept(fix(10,.001, 80, 10)));
        assertNull(meter.accept(fix(20,.2, 4, 10)));
        meter.reset();
        assertNull(meter.accept(fix(30, .3, 4, 10)));
        assertNull(meter.accept(new TripMeter.Fix(99999999, 40000, 0,.301,4,10)));
    }
    @Test public void idleReceiverWithoutSpeedCannotTurnAlternatingFixesIntoDistance() {
        for (int i=0;i<80;i++) assertNull(meter.accept(fix(i*8,i%2*.0002,5,-1)));
    }
    @Test public void coherentMovementWithMissingSpeedRetainsBothConfirmedLegs() {
        assertNull(meter.accept(fix(0,0,5,-1)));
        assertNull(meter.accept(fix(8,.0002,5,-1)));
        var confirmed = meter.accept(fix(16,.0004,5,-1));
        assertEquals(.0445,confirmed.km(),.001);
        assertEquals(1000000,confirmed.start());
        assertEquals(1016000,confirmed.end());
        meter.reset();
        assertNull(meter.accept(fix(30,.003,5,-1)));
    }
    @Test public void parkedCloudAcrossSeededHeadingsAndSmallUrbanLegsWithoutSpeed() {
        java.util.Random rng = new java.util.Random(1206);
        for (int i=0;i<1400;i++) {
            double angle = rng.nextDouble()*2*Math.PI, radius = rng.nextDouble()*.00013;
            assertNull(meter.accept(new TripMeter.Fix(1000000L+i*8000L,i*8000L,
                    radius*Math.sin(angle),radius*Math.cos(angle),4,-1)));
        }
        meter.reset();
        double km=0;
        for (int i=0;i<=10;i++) {
            var leg=meter.accept(fix(i*8,i*.0001,4,-1));
            if (leg != null) km+=leg.km();
        }
        assertTrue(km >= .08 && km <= .112);
    }
}
