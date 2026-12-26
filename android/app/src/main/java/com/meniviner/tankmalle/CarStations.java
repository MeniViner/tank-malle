package com.meniviner.tankmalle;

import android.content.Context;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.*;
import java.util.*;
import org.json.*;

/** Only the bundled public register can establish a POI or a navigation target. */
final class CarStations {
    enum Filter { ALL, VISITED, PRICED }
    record Station(String id, String name, double lat, double lon, String paid, boolean visited, String address, String brand,
                   Double lastPricePerLiter, String lastPriceDate) {
        Station(String id,String name,double lat,double lon,String paid,boolean visited,String address,String brand) {
            this(id,name,lat,lon,paid,visited,address,brand,null,"");
        }
        Station(String id, String name, double lat, double lon, String paid, boolean visited) {
            this(id, name, lat, lon, paid, visited, "", "");
        }
        boolean located() { return coordinates(lat,lon); }
        boolean priced() {
            return lastPricePerLiter != null && Double.isFinite(lastPricePerLiter)
                    && lastPricePerLiter >= 0 && lastPricePerLiter <= 1000 && validDate(lastPriceDate);
        }
        String key() { return id.isEmpty() ? name + "|" + lat + "|" + lon : id; }
    }
    record Match(Station station, double meters) {}
    record Result(List<Match> rows, int total) {}

    static boolean coordinates(double lat, double lon) {
        return Double.isFinite(lat) && Math.abs(lat) <= 90 && Double.isFinite(lon) && Math.abs(lon) <= 180
                && (lat != 0 || lon != 0);
    }
    // The bridge has already restricted prices to the active fuel type. A formatted
    // string or ambiguous day/month from an older OTA is never price evidence.
    private static boolean validDate(String text) {
        if (text == null || !text.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return false;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Jerusalem"));
        format.setLenient(false);
        Date date = format.parse(text, new ParsePosition(0));
        return date != null && date.getTime() > 0 && date.getTime() <= System.currentTimeMillis();
    }
    record Catalog(List<Station> stations, boolean partial) {}
    static Catalog catalog(Context context) throws IOException, JSONException {
        StringBuilder json = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                context.getAssets().open("public/fuel-stations.json"), StandardCharsets.UTF_8))) {
            char[] chunk = new char[8192];
            for (int n; (n=reader.read(chunk)) != -1;) json.append(chunk,0,n);
        }
        return parseCatalog(new JSONObject(json.toString()).getJSONArray("stations"));
    }
    static Catalog parseCatalog(JSONArray rows) {
        List<Station> result = new ArrayList<>();
        for (int i=0;i<rows.length();i++) {
            JSONObject s = rows.optJSONObject(i);
            if (s == null || !(s.opt("n") instanceof String name) || name.trim().isEmpty()) continue;
            result.add(new Station(s.optString("i",""), name, s.optDouble("lat"), s.optDouble("lng"),
                    "", false, s.optString("a",""), s.optString("c","")));
        }
        return new Catalog(Collections.unmodifiableList(result), result.isEmpty() || result.size() < rows.length());
    }
    static List<Station> history(JSONArray rows) {
        List<Station> result = new ArrayList<>();
        if (rows != null) for (int i=0;i<Math.min(100,rows.length());i++) {
            JSONObject s = rows.optJSONObject(i);
            if (s == null || !(s.opt("id") instanceof String id) || id.isEmpty()) continue;
            Double price = s.opt("lastPricePerLiter") instanceof Number n ? n.doubleValue() : null;
            result.add(new Station(id,"",Double.NaN,Double.NaN,"",true,"","",price,s.optString("lastPriceDate","")));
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
        for (Station s: catalog) if (!s.name.isEmpty()) official.putIfAbsent(s.key(),s);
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
        if (!station.located() || !coordinates(latitude, longitude)) return Double.NaN;
        double north = Math.toRadians(station.lat - latitude), east = Math.toRadians(station.lon - longitude);
        double h = Math.pow(Math.sin(north / 2), 2) + Math.cos(Math.toRadians(station.lat))
                * Math.cos(Math.toRadians(latitude)) * Math.pow(Math.sin(east / 2), 2);
        return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
    }
    /** Shared by the list, search and map. Count all matches before the host cap.
     * Keep the order from the first fix while rendering distances from the latest usable fix. */
    static Result results(List<Station> catalog, List<Station> history, String query, Filter filter,
                          Double lat, Double lon, int maximum, boolean map) {
        String trimmed = query.trim().toLowerCase(Locale.ROOT);
        String[] words = trimmed.isEmpty() ? new String[0] : trimmed.split("\\s+");
        List<Match> options = new ArrayList<>();
        boolean located = lat != null && lon != null && coordinates(lat,lon);
        outer: for (Station station : directory(catalog,history)) {
            if (words.length > 0) {
                String text = (station.name + " " + station.brand + " " + station.address).toLowerCase(Locale.ROOT);
                for (String word : words) if (!text.contains(word)) continue outer;
            }
            if (filter == Filter.VISITED && !station.visited || filter == Filter.PRICED && !station.priced()) continue;
            if (map && !station.located()) continue;
            options.add(new Match(station, located ? metersFrom(lat,lon,station) : Double.NaN));
        }
        if (located) options.sort(Comparator.<Match>comparingInt(m -> m.station.visited && m.meters <= 5000 ? 0 : 1)
                .thenComparingDouble(Match::meters));
        int shown = Math.max(0, Math.min(maximum, options.size()));
        return new Result(new ArrayList<>(options.subList(0,shown)),options.size());
    }
    static List<Match> rank(List<Station> catalog, List<Station> history, Double lat, Double lon) {
        return results(catalog,history,"",lat == null || lon == null ? Filter.VISITED : Filter.ALL,
                lat,lon,Integer.MAX_VALUE,false).rows();
    }
}
