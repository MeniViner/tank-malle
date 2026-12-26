package com.meniviner.tankmalle;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Presentation only. The asset generator owns filtering, evidence, totals, rates and estimates. */
final class CarDemoText {
    enum Page { VEHICLE, JOURNAL, COST, STATIONS }
    private static final String[] PERIODS = {"last30", "month", "year", "missing"};
    private final boolean he;
    private final DecimalFormat number = new DecimalFormat("#,##0.##", DecimalFormatSymbols.getInstance(Locale.US));

    CarDemoText(boolean hebrew) { he = hebrew; }
    static boolean hebrew(Context context) {
        String language = context.getResources().getConfiguration().getLocales().get(0).getLanguage();
        return "he".equals(language) || "iw".equals(language);
    }

    static JSONObject load(Context context) throws IOException, JSONException {
        try (InputStream input = context.getAssets().open("car-demo.json")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = input.read(buffer)) > 0;) {
                if (out.size() + n > 32768) throw new IOException("Oversize fixture");
                out.write(buffer, 0, n);
            }
            JSONObject data = new JSONObject(out.toString("UTF-8"));
            if (data.getInt("schemaVersion") != 1 || !"Sunny".equals(data.getString("nickname"))
                    || !"שמש".equals(data.getString("nicknameHe")))
                throw new JSONException("Unexpected demo");
            return data;
        }
    }

    String label(String english, String hebrew) { return he ? hebrew : english; }
    String title(Page page) {
        return switch (page) {
            case VEHICLE -> label("My Vehicle", "הרכב שלי");
            case JOURNAL -> label("Journal", "יומן");
            case COST -> label("Cost/km", "עלות לק״מ");
            case STATIONS -> label("Stations", "תחנות");
        };
    }

    String period(int index) {
        return switch (index) {
            case 0 -> label("Last 30 days", "30 ימים אחרונים");
            case 1 -> label("This month", "החודש");
            case 2 -> label("Year to date", "מתחילת השנה");
            default -> label("Missing data", "נתונים חסרים");
        };
    }

    private String unavailable() { return label("Unavailable", "אין נתונים"); }
    private static String isolate(String value) { return "\u2066" + value + "\u2069"; }
    private String km(double value) { return isolate(number.format(value) + label(" km", " ק״מ")); }
    private String money(long agorot) { return isolate(CarMoney.whole(agorot).replace('-', '−')); }
    private String rate(double value) { return isolate(CarMoney.price(value).replace('-', '−') + label("/km", "/ק״מ")); }
    private static String date(JSONObject data, String key) throws JSONException {
        String day = data.getString(key);
        if (!day.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw new JSONException("Invalid day");
        return isolate(day.substring(8) + "." + day.substring(5, 7) + "." + day.substring(0, 4));
    }
    private static String dates(JSONObject data) throws JSONException {
        return date(data, "from") + " – " + date(data, "to");
    }

    String report(JSONObject data, Page page, int index, int limit) throws JSONException {
        JSONObject snapshot = data.getJSONArray("periods").getJSONObject(index);
        if (!PERIODS[index].equals(snapshot.getString("period"))
                || !data.getString("asOf").equals(snapshot.getString("to")))
            throw new JSONException("Invalid fixture period");
        StringBuilder body = new StringBuilder(label("Demo", "הדגמה")).append(" · ")
                .append(data.getString(he ? "nicknameHe" : "nickname")).append(" · ")
                .append(period(index)).append("\n").append(dates(snapshot)).append("\n\n");
        switch (page) {
            case VEHICLE -> vehicle(body, snapshot);
            case JOURNAL -> journal(body, snapshot, limit);
            case COST -> cost(body, snapshot);
            case STATIONS -> throw new JSONException("Stations uses the public root");
        }
        return body.toString();
    }

    private void vehicle(StringBuilder body, JSONObject snapshot) throws JSONException {
        JSONObject coverage = snapshot.getJSONObject("coverage");
        body.append(label("Odometer · ", "מד מרחק · "));
        if (coverage.isNull("km")) body.append(unavailable());
        else body.append(km(coverage.getDouble("km"))).append("\n")
                .append(label("Documented interval · ", "כיסוי מתועד · ")).append(dates(coverage));
        body.append("\n\n").append(label("GPS trips · ", "נסיעות GPS · "));
        if (snapshot.isNull("gpsKm")) body.append(unavailable());
        else {
            body.append(km(snapshot.getDouble("gpsKm")));
            if (snapshot.getBoolean("gpsPartial")) body.append(label(" · Partial coverage", " · כיסוי חלקי"));
            body.append("\n").append(label("Reported separately from the odometer", "מוצג בנפרד ממד המרחק"));
        }
        if (snapshot.optDouble("kmPerL") > 0) {
            body.append("\n\n").append(label("Fuel logs this period · ", "מתדלוקים בתקופה · "))
                    .append(isolate(number.format(snapshot.getDouble("kmPerL")) + label(" km/L", " ק״מ לליטר")));
        } else if (!snapshot.isNull("serviceDay")) {
            body.append("\n\n").append(label("Service reminder · ", "תזכורת לטיפול · "))
                    .append(date(snapshot, "serviceDay"));
        }
    }

    private void journal(StringBuilder body, JSONObject snapshot, int limit) throws JSONException {
        JSONArray trips = snapshot.getJSONArray("trips"), log = snapshot.getJSONArray("log");
        int tripCount = Math.min(trips.length(), Math.max(limit / 2, limit - log.length()));
        int logCount = Math.min(log.length(), limit - tripCount);
        body.append(label("Measured trips", "נסיעות שנמדדו"));
        if (trips.length() == 0) body.append(" · ").append(unavailable());
        for (int i = 0; i < tripCount; i++) {
            JSONObject trip = trips.getJSONObject(i);
            body.append("\n").append(date(trip, "day")).append(" · ").append(km(trip.getDouble("km")));
        }
        body.append("\n\n").append(label("Vehicle log", "יומן הרכב"));
        if (log.length() == 0) body.append(" · ").append(unavailable());
        for (int i = 0; i < logCount; i++) {
            JSONObject item = log.getJSONObject(i);
            String type = switch (item.getString("type")) {
                case "fuel" -> label("Fuel", "תדלוק");
                case "charge" -> label("Charge", "טעינה");
                case "service" -> label("Service", "טיפול");
                case "expense" -> label("Expense", "הוצאה");
                case "odometer" -> label("Odometer", "מד מרחק");
                default -> throw new JSONException("Unknown journal type");
            };
            body.append("\n").append(date(item, "day")).append(" · ").append(type);
            if (!item.isNull("odometer")) body.append(" · ").append(km(item.getDouble("odometer")));
            if (!item.isNull("agorot")) body.append(" · ").append(money(item.getLong("agorot")));
        }
        if (tripCount < trips.length() || logCount < log.length())
            body.append("\n\n").append(label("Latest entries shown", "מוצגות הרשומות האחרונות"));
    }

    private void line(StringBuilder body, JSONObject data, String field, String label) throws JSONException {
        if (!data.isNull(field)) body.append("\n").append(label).append(" · ").append(rate(data.getDouble(field)));
    }

    private void cost(StringBuilder body, JSONObject snapshot) throws JSONException {
        JSONObject cost = snapshot.getJSONObject("cost"), coverage = snapshot.getJSONObject("coverage");
        body.append(label("Documented net · Excludes depreciation", "נטו מתועד · ללא ירידת ערך"));
        if (coverage.optDouble("km") > 0 && !cost.isNull("perKm") && !cost.isNull("netAgorot")) {
            body.append("\n").append(rate(cost.getDouble("perKm"))).append(" · ")
                    .append(money(cost.getLong("netAgorot"))).append(" / ").append(km(coverage.getDouble("km")))
                    .append("\n").append(dates(coverage)).append("\n");
            line(body, cost, "fuelPerKm", label("Fuel / electricity", "דלק או חשמל"));
            if (cost.isNull("insurancePerKm")) body.append(label("\nPaid insurance · Unavailable", "\nביטוח ששולם · אין נתונים"));
            line(body, cost, "insurancePerKm", label("Paid insurance", "ביטוח ששולם"));
            line(body, cost, "servicePerKm", label("Service", "טיפולים"));
            line(body, cost, "parkingPerKm", label("Parking / tolls", "חניה ואגרות"));
            line(body, cost, "otherPerKm", label("Other", "אחר"));
            line(body, cost, "refundPerKm", label("Refunds", "החזרים"));
        } else body.append("\n").append(label("Insufficient records", "אין מספיק תיעוד"));

        JSONObject estimate = snapshot.getJSONObject("estimate");
        body.append("\n\n").append(label("Estimated ownership cost/km", "אומדן עלות בעלות לק״מ"));
        if (!estimate.isNull("perKm") && estimate.optDouble("monthlyKm") > 0) {
            body.append("\n").append(rate(estimate.getDouble("perKm"))).append(" · ")
                    .append(km(estimate.getDouble("monthlyKm"))).append(label(" per month (estimate)", " בחודש לפי אומדן"));
        } else body.append("\n").append(unavailable());
        if (!"complete".equals(estimate.optString("insurance"))) {
            body.append("\n").append("partial".equals(estimate.optString("insurance"))
                    ? label("Partial insurance data", "נתוני ביטוח חלקיים")
                    : label("Missing insurance data", "חסרים נתוני ביטוח"));
        }
        line(body, estimate, "mandatoryPerKm", label("Mandatory insurance", "ביטוח חובה"));
        line(body, estimate, "additionalPerKm", label("Additional insurance", "ביטוח נוסף"));
    }
}
