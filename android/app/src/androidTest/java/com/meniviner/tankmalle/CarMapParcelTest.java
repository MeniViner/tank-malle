package com.meniviner.tankmalle;

import android.os.Parcel;
import androidx.car.app.model.*;
import androidx.car.app.serialization.Bundleable;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Exercise the same Android parcel boundary as the projected host on a real Android runtime. */
@RunWith(AndroidJUnit4.class)
public class CarMapParcelTest {
    @Test public void stationDetailsSurviveAndroidParcelSerialization() throws Exception {
        var station = new CarStations.Station("1","תחנת בדיקה",32,34,"שילמת 7.25 ₪ לליטר",true);
        var template = CarStationMap.build(androidx.test.platform.app.InstrumentationRegistry.getInstrumentation()
                .getTargetContext(),"Map",new CarStations.Result(List.of(new CarStations.Match(station,1250)),1),
                "1",selected -> {},null);
        Parcel parcel = Parcel.obtain();
        try {
            var envelope = Bundleable.create(template);
            envelope.writeToParcel(parcel, 0);
            parcel.setDataPosition(0);
            var restored = (PlaceListMapTemplate)Bundleable.CREATOR.createFromParcel(parcel).get();
            var row = (Row)restored.getItemList().getItems().get(0);
            assertTrue(row.isBrowsable());
            assertFalse(restored.isCurrentLocationEnabled());
            assertEquals(Action.BACK,restored.getHeaderAction());
            assertTrue(row.getTexts().get(0).toString().contains("\u20661.3 "));
            assertEquals(2,row.getTexts().size());
            assertEquals("תחנת בדיקה",row.getTitle().toString());
            assertEquals(32,row.getMetadata().getPlace().getLocation().getLatitude(),0);
            assertNotNull(row.getOnClickDelegate());
        } finally {
            parcel.recycle();
        }
    }
}
