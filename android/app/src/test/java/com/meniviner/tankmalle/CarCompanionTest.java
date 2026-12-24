package com.meniviner.tankmalle;

import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

public class CarCompanionTest {
    @Test public void joinsHistoricalPriceOnlyToTheSameStationId() {
        var publicRows=List.of(new CarStations.Station("1","חדש",31.0,35.0,"",false),
                new CarStations.Station("2","חדש",31.001,35.0,"",false));
        var visits=List.of(new CarStations.Station("1","קודם",Double.NaN,Double.NaN,"מחיר קודם",true));
        var matches=CarStations.rank(publicRows,visits,31.001,35.0);
        assertEquals("1",matches.get(0).station().id());
        assertEquals("מחיר קודם",matches.get(0).station().paid());
        assertEquals("",matches.get(1).station().paid());
        assertEquals(1,CarStations.rank(publicRows,visits,null,null).size());
    }
    @Test public void aFarFavoriteCannotOutrankNearbyAndUnlocatedCannotNavigate() {
        var near=new CarStations.Station("1","near",31.0,35,"",false);
        var far=new CarStations.Station("2","far",31.25,35,"",true);
        var missing=new CarStations.Station("3","absent",Double.NaN,35,"",true);
        var list=CarStations.rank(List.of(near,new CarStations.Station("2","far",31.25,35,"",false)),List.of(far,missing),31.0,35.0);
        assertEquals(2,list.size());
        assertEquals(near,list.get(0).station());
    }
    @Test public void nearestStationIsOnlySuggestedAtAnUnambiguousPump() {
        var a=new CarStations.Station("a","A",31,35,"",false);
        var b=new CarStations.Station("b","B",31,35.001,"",true);
        assertNull(CarStations.atPump(List.of(new CarStations.Match(a,75),new CarStations.Match(b,100))));
        assertNull(CarStations.atPump(List.of(new CarStations.Match(a,119),new CarStations.Match(b,121))));
        assertNull(CarStations.atPump(List.of(new CarStations.Match(a,125))));
        assertEquals(a,CarStations.atPump(List.of(new CarStations.Match(b,110),new CarStations.Match(a,15))));
    }
    @Test public void liveRangePaysOnlyForDistanceAfterThePublishedProjection() {
        var r=CarRange.project(35,50,.1,10,40,25,0,45,false,0,0,1000,500);
        assertEquals(33,r.liters(),.0001);
        assertEquals(230,r.kmToReserve(),.0001);
        assertEquals(35,CarRange.project(35,50,.1,10,40,25,0,25,false,0,0,1000,500).liters(),.0001);
        assertEquals(0,CarRange.project(1,50,.1,10,40,0,.95,30,false,0,0,1000,500).kmToReserve(),0);
    }
}
