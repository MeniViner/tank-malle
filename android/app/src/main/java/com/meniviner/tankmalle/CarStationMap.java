package com.meniviner.tankmalle;

import androidx.car.app.model.*;
import java.util.List;
import java.util.Locale;
import java.util.function.Consumer;

final class CarStationMap {
    static PlaceListMapTemplate build(List<CarStations.Match> matches, int limit, boolean located,
                                      Consumer<CarStations.Station> navigate) {
        return build(matches, limit, located, navigate, null);
    }

    static PlaceListMapTemplate build(List<CarStations.Match> matches, int limit, boolean located,
                                      Consumer<CarStations.Station> navigate,
                                      OnContentRefreshListener refresh) {
        ItemList.Builder rows = new ItemList.Builder().setNoItemsMessage(located
                ? "אין תחנות באזור הזה" : "אין מיקום עדכני. התחנות מהיומן זמינות ברשימת התחנות.");
        int added = 0;
        for (CarStations.Match match : matches) {
            if (!located || added >= Math.min(12, limit)) break;
            CarStations.Station station = match.station();
            double meters = match.meters();
            if (!station.located() || !Double.isFinite(meters) || meters < 0) continue;
            String distance = meters < 1000 ? Math.round(meters) + " מ׳" :
                    String.format(Locale.forLanguageTag("he-IL"), "%.1f ק״מ", meters / 1000);
            PlaceMarker marker = new PlaceMarker.Builder().setLabel(Integer.toString(++added))
                    .setColor(station.visited() ? CarColor.BLUE : CarColor.DEFAULT).build();
            Place place = new Place.Builder(CarLocation.create(station.lat(), station.lon())).setMarker(marker).build();
            Row.Builder row = new Row.Builder().setTitle(station.name()).setBrowsable(true).addText(distance + " בקו אווירי")
                    .setMetadata(new Metadata.Builder().setPlace(place).build())
                    .setOnClickListener(() -> navigate.accept(station));
            if (!station.paid().isEmpty()) row.addText(station.paid());
            rows.addItem(row.build());
        }
        PlaceListMapTemplate.Builder template = new PlaceListMapTemplate.Builder().setTitle("מפת תחנות").setHeaderAction(Action.BACK)
                .setCurrentLocationEnabled(false).setItemList(rows.build());
        if (refresh != null) template.setOnContentRefreshListener(refresh);
        return template.build();
    }
}
