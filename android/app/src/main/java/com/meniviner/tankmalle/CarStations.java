package com.meniviner.tankmalle;

import android.content.Context;
import java.io.*;
import java.util.*;
import org.json.*;

/** Public catalog coordinates plus the selected driver's last paid price. */
final class CarStations {
    record Station(String id, String name, double lat, double lon, String paid, boolean visited, String address, String brand,
                   Double lastPricePerLiter, String lastPriceDate) {
        Station(String id,String name,double lat,double lon,String paid,boolean visited,String address,String brand) {
            this(id,name,lat,lon,paid,visited,address,brand,null,"");
        }
        Station(String id, String name, double lat, double lon, String paid, boolean visited) {
            this(id, name, lat, lon, paid, visited, "", "");
        }
        boolean located() { return Double.isFinite(lat) && Math.abs(lat) <= 90 && Double.isFinite(lon) && Math.abs(lon) <= 180; }
        String key() { return id.isEmpty() ? name + "|" + lat + "|" + lon : id; }
    }
    record Match(Station station, double meters) {}
    static List<Station> catalog(Context context) throws IOException, JSONException {
        StringBuilder json = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(context.getAssets().open("public/fuel-stations.json"), "UTF-8"))) {
            char[] chunk = new char[8192];
            for (int n; (n=reader.read(chunk)) != -1;) json.append(chunk,0,n);
        }
        JSONArray rows = new JSONObject(json.toString()).getJSONArray("stations");
        List<Station> result = new ArrayList<>();
        for (int i=0;i<rows.length();i++) {
            JSONObject s = rows.getJSONObject(i);
            result.add(new Station(s.isNull("i") ? "" : s.optString("i"), s.optString("n"), s.optDouble("lat"), s.optDouble("lng"), "", false, s.optString("a"), s.optString("c")));
        }
        return result;
    }
    static List<Station> history(JSONArray rows) {
        List<Station> result = new ArrayList<>();
        if (rows != null) for (int i=0;i<rows.length();i++) {
            JSONObject s = rows.optJSONObject(i);
            if (s == null || s.isNull("id") || s.optString("id").isEmpty()) continue;
            Object raw=s.opt("lastPricePerLiter");
            Double price=raw instanceof Number n && Double.isFinite(n.doubleValue()) && n.doubleValue()>=0
                    ? n.doubleValue() : null;
            result.add(new Station(s.optString("id"),s.optString("name"),s.optDouble("lat"),s.optDouble("lng"),
                    s.optString("paid"),true,"","",price,price==null ? "" : s.optString("lastPriceDate","")));
        }
        return result;
    }
    static Station atPump(List<Match> candidates) {
        Match closest = null, second = null;
        for (Match m : candidates) {
            if (!Double.isFinite(m.meters)) continue;
            if (closest == null || m.meters < closest.meters) { second = closest; closest = m; }
            else if (second == null || m.meters < second.meters) second = m;
        }
        return closest != null && closest.meters <= 120 && (second == null || second.meters - closest.meters >= 60) ? closest.station : null;
    }
    private static Collection<Station> directory(List<Station> catalog, List<Station> history) {
        Map<String,Station> official = new LinkedHashMap<>(), stations = new LinkedHashMap<>();
        for (Station s: catalog) if (s.located() && !s.name.isEmpty()) official.putIfAbsent(s.key(),s);
        // History is already newest-first. Preserve that order when location is unavailable.
        for (Station s: history) {
            Station known = s.id.isEmpty() ? null : official.get(s.key());
            if (known != null) stations.putIfAbsent(s.key(),new Station(known.id,known.name,known.lat,known.lon,s.paid,true,known.address,known.brand,
                    s.lastPricePerLiter,s.lastPriceDate));
        }
        official.forEach(stations::putIfAbsent);
        return stations.values();
    }
    static Station find(List<Station> catalog, List<Station> history, String key) {
        for (Station station : directory(catalog, history)) if (station.key().equals(key)) return station;
        return null;
    }
    static double metersFrom(double latitude, double longitude, Station station) {
        double north = Math.toRadians(station.lat - latitude), east = Math.toRadians(station.lon - longitude);
        double h = Math.pow(Math.sin(north / 2), 2) + Math.cos(Math.toRadians(station.lat))
                * Math.cos(Math.toRadians(latitude)) * Math.pow(Math.sin(east / 2), 2);
        return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
    }
    static List<Station> search(List<Station> catalog, List<Station> history, String query, int maximum) {
        List<Station> results = new ArrayList<>();
        String trimmed = query.trim().toLowerCase(Locale.ROOT);
        if (trimmed.isEmpty() || maximum <= 0) return results;
        String[] words = trimmed.split("\\s+");
        for (Station station : directory(catalog, history)) {
            String text = (station.name + " " + station.brand + " " + station.address).toLowerCase(Locale.ROOT);
            boolean matches = true;
            for (String word : words) if (!text.contains(word)) { matches = false; break; }
            if (!matches) continue;
            results.add(station);
            if (results.size() == maximum) break;
        }
        return results;
    }
    static List<Match> rank(List<Station> catalog, List<Station> history, Double lat, Double lon) {
        List<Match> options = new ArrayList<>();
        for (Station s: directory(catalog, history)) {
            if (lat == null || lon == null) {
                if (s.visited) options.add(new Match(s,Double.NaN));
                continue;
            }
            double meters = metersFrom(lat, lon, s);
            if (meters <= 50_000) options.add(new Match(s,meters));
        }
        options.sort(Comparator.<Match>comparingInt(m -> m.station.visited && m.meters <= 5000 ? 0 : 1)
                .thenComparingDouble(Match::meters));
        return options;
    }
}
