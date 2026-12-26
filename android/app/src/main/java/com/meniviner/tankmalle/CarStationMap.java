package com.meniviner.tankmalle;

import android.content.Context;
import androidx.car.app.model.*;
import java.util.Locale;
import java.util.function.Consumer;

/** A host-owned map. No second GPS subscription, surface, or tile service. */
final class CarStationMap {
    static String isolate(String text) { return "\u2066" + text + "\u2069"; }

    static String distance(Context context, double meters) {
        if (!Double.isFinite(meters) || meters < 0) return "";
        String number = meters < 1000 ? Long.toString(Math.round(meters))
                : String.format(Locale.ROOT, "%.1f", meters / 1000);
        return context.getString(R.string.poi_air,
                isolate(number + " " + context.getString(meters < 1000 ? R.string.poi_meter : R.string.poi_km)));
    }

    static String paid(Context context, CarStations.Station station) {
        if (!station.priced()) return "";
        return context.getString(R.string.poi_paid,
                isolate(CarMoney.price(station.lastPricePerLiter()) + "/" + context.getString(R.string.poi_liter)),
                isolate(station.lastPriceDate()));
    }

    static Row.Builder row(Context context, CarStations.Match match, String selected, Consumer<String> choose) {
        CarStations.Station station = match.station();
        String key = station.key();
        String distance = distance(context,match.meters());
        String line = station.address();
        if (!distance.isEmpty()) line = line.isEmpty() ? distance : distance + " · " + line;
        Row.Builder row = new Row.Builder().setTitle(station.name()).setBrowsable(true)
                .setOnClickListener(() -> choose.accept(key));
        if (!line.isEmpty()) row.addText(line);
        String evidence = paid(context,station);
        if (evidence.isEmpty() && station.visited()) evidence = context.getString(R.string.poi_visited);
        if (key.equals(selected)) evidence = context.getString(R.string.poi_selected)
                + (evidence.isEmpty() ? "" : " · " + evidence);
        if (!evidence.isEmpty()) row.addText(evidence);
        return row;
    }

    static PlaceListMapTemplate build(Context context, String title, CarStations.Result results, String selected,
                                      Consumer<String> choose, OnContentRefreshListener refresh) {
        var rows = new ItemList.Builder().setNoItemsMessage(context.getString(R.string.poi_empty));
        int added = 0;
        for (CarStations.Match match : results.rows()) {
            if (added >= 12) break;
            CarStations.Station station = match.station();
            if (!station.located() || !Double.isFinite(match.meters()) || match.meters() < 0) continue;
            PlaceMarker marker = new PlaceMarker.Builder().setLabel(Integer.toString(++added))
                    .setColor(station.visited() ? CarColor.BLUE : CarColor.DEFAULT).build();
            Place place = new Place.Builder(CarLocation.create(station.lat(), station.lon())).setMarker(marker).build();
            rows.addItem(row(context,match,selected,choose).setMetadata(new Metadata.Builder().setPlace(place).build()).build());
        }
        var template = new PlaceListMapTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK)
                .setCurrentLocationEnabled(false).setItemList(rows.build());
        if (refresh != null) template.setOnContentRefreshListener(refresh);
        return template.build();
    }
}
