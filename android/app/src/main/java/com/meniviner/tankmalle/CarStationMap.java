package com.meniviner.tankmalle;

import android.text.SpannableString;
import android.text.Spanned;
import androidx.car.app.model.*;
import java.util.List;
import java.util.function.Consumer;

final class CarStationMap {
    static PlaceListMapTemplate build(List<CarStations.Match> matches, int limit, boolean located,
                                      Consumer<CarStations.Station> navigate) {
        ItemList.Builder rows = new ItemList.Builder().setNoItemsMessage(located
                ? "אין תחנות באזור הזה" : "אין מיקום עדכני. התחנות מהיומן זמינות ברשימת התחנות.");
        int added = 0;
        for (CarStations.Match match : matches) {
            if (!located || added >= limit) break;
            CarStations.Station station = match.station();
            double meters = match.meters();
            if (!station.located() || !Double.isFinite(meters) || meters < 0) continue;
            Distance distance = meters < 1000 ? Distance.create(meters, Distance.UNIT_METERS)
                    : Distance.create(meters / 1000, Distance.UNIT_KILOMETERS_P1);
            SpannableString line = new SpannableString("  בקו אווירי");
            line.setSpan(DistanceSpan.create(distance), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            PlaceMarker marker = new PlaceMarker.Builder().setLabel(Integer.toString(++added))
                    .setColor(station.visited() ? CarColor.BLUE : CarColor.DEFAULT).build();
            Place place = new Place.Builder(CarLocation.create(station.lat(), station.lon())).setMarker(marker).build();
            Row.Builder row = new Row.Builder().setTitle(station.name()).addText(line)
                    .setMetadata(new Metadata.Builder().setPlace(place).build())
                    .setOnClickListener(() -> navigate.accept(station));
            if (!station.paid().isEmpty()) row.addText(station.paid());
            rows.addItem(row.build());
        }
        return new PlaceListMapTemplate.Builder().setTitle("תחנות על המפה").setHeaderAction(Action.BACK)
                .setCurrentLocationEnabled(located).setItemList(rows.build()).build();
    }
}
