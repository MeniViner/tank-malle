package com.meniviner.tankmalle;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class CarRangeParityTest {
    @Test public void sameCasesAsPhoneIncludingShortDaysAndOutages() throws Exception {
        try (var reader = new BufferedReader(new InputStreamReader(
                Objects.requireNonNull(getClass().getResourceAsStream("/car-range-cases.csv")), StandardCharsets.UTF_8))) {
            reader.readLine();
            for (String line; (line = reader.readLine()) != null;) {
                String[] v = line.split(",");
                double routine = Double.parseDouble(v[0]), expected = Double.parseDouble(v[4]);
                var result = CarRange.project(30,50,.1,5,routine,30,Double.parseDouble(v[2]),
                        Double.parseDouble(v[1]),Boolean.parseBoolean(v[3]),0,0,1000,1000);
                assertEquals(line,30-(expected-30)*.1,result.liters(),.000001);
                assertEquals((result.liters()-5)/.1,result.kmToReserve(),.00001);
            }
        }
    }
    @Test public void clampsOnlyAfterRecalculatingRawBalance() {
        assertEquals(45,CarRange.project(47,45,.1,4,0,10,0,0,false,0,0,1000,100).liters(),0);
        assertNull(CarRange.project(-5,45,.1,4,0,0,0,0,false,0,0,1000,100));
    }
    @Test public void unusableEvidenceNeverBecomesAZeroEstimate() {
        assertNull(CarRange.project(10,50,0,4,0,0,0,0,false,0,0,1000,100));
        assertNull(CarRange.project(10,50,.1,4,0,0,0,0,false,0,0,1000,1001));
        assertNull(CarRange.project(10,50,.1,4,0,0,0,0,false,0,0,0,0));
    }
    @Test public void recentVisitOrderAndOfficialCoordinatesSurviveStaleHistory() {
        var a = new CarStations.Station("a","A",31,35,"",false);
        var b = new CarStations.Station("b","B",31.01,35,"",false);
        var visits = List.of(new CarStations.Station("b","old B",33,35,"7.50",true),
                new CarStations.Station("a","old A",31,35,"",true));
        var list = CarStations.rank(List.of(a,b),visits,null,null);
        assertEquals("B",list.get(0).station().name());
        assertEquals(31.01,list.get(0).station().lat(),0);
        assertEquals("7.50",CarStations.rank(List.of(a,b),visits,31.01,35.0).get(0).station().paid());
    }
}
