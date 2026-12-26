package com.meniviner.tankmalle;

import androidx.car.app.hardware.common.CarValue;
import androidx.car.app.hardware.info.EnergyLevel;
import androidx.car.app.model.Row;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class CarRangeScreenTest {
    private static String body(Row row) { return row.getTexts().get(0).toString(); }
    private static EnergyLevel sample(float fuel, float meters) {
        return new EnergyLevel.Builder().setFuelPercent(new CarValue<>(fuel,1000,CarValue.STATUS_SUCCESS))
            .setRangeRemainingMeters(new CarValue<>(meters,3000,CarValue.STATUS_SUCCESS)).build();
    }
    @Test public void distinctSourcesExpiryAndEV() {
        var readings = new CarReadings();
        var journal = new CarRangeScreen.Estimate(52,222,1234567890,false);
        for (int value : new int[]{0,100}) {
            readings.updateEnergy(sample(value,370000));
            var rows = CarRangeScreen.rows(false,false,readings,journal,1234567890,5000);
            assertTrue(body(rows.get(0)).contains(value+"%"));
            assertTrue(body(rows.get(1)).contains("370 km"));
            assertTrue(body(rows.get(2)).contains("222 km"));
            assertTrue(body(rows.get(2)).contains("Journal"));
            var ev = CarRangeScreen.rows(false,true,readings,journal,1234567890,5000);
            assertEquals(1,ev.size());
            assertTrue(body(ev.get(0)).contains("370 km"));
        }
        var stale = CarRangeScreen.rows(false,false,readings,null,1234567890,121000);
        assertEquals("Unavailable",body(stale.get(0)));
        assertTrue(body(stale.get(1)).contains("370 km"));
        assertEquals("Unavailable",body(CarRangeScreen.rows(false,true,readings,null,1234567890,123000).get(0)));
        readings.updateEnergy(sample(101,0));
        assertNull(readings.fuel);
        assertNull(readings.rangeMeters);
        readings.stop();
    }
    @Test public void staleAndInvalidAreNotZero() throws Exception {
        long now = 100000000L;
        JSONObject r = new JSONObject().put("liters",0).put("capacity",50).put("asOf",now)
            .put("rate",0.1).put("reserve",5);
        assertEquals(0,CarRangeScreen.estimate(r,now,null).percent(),0);
        assertNull(CarRangeScreen.estimate(r,now-1,null));
        assertNull(CarRangeScreen.estimate(r,now+86_400_000,null));
        assertNull(CarRangeScreen.estimate(r.put("rate",0),now,null));
    }
}
