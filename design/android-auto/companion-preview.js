// Shared by the two interactive design studies. All trips, stops and prices here are fixtures.
window.createCompanionPreview = function ({family, state, pumpStation, segment, average, ui}) {
  const {act, actions, empty, factLine, heading, layer, reading, routeBtn, sectionTitle, sheet, source, split} = ui;
  const kinds = {fillup: "תדלוק", expense: "הוצאה", issue: "תקלה"};
  const memory = new Map();
  const isParked = () => state.mode === "park";
  const key = () => "tank-design-stops/" + family + "/" + state.sample;
  const pump = () => state.sample === "at-pump" ? pumpStation[1] : "";
  // Use the same fix for the station suggestion, the map dot and every distance label.
  const cityFix = {lat: 32.091, lng: 34.7778};
  const pumpFix = {lat: pumpStation[4] + 12 / 111195, lng: pumpStation[5]};
  const activeFix = () => state.sample === "at-pump" ? pumpFix : cityFix;
  const pumpDistances = new Map();
  function kilometers(station) {
    if (state.sample !== "at-pump") return station[state.sample === "desert" ? 7 : 6] / 1000;
    if (pumpDistances.has(station)) return pumpDistances.get(station);
    const rad = Math.PI / 180;
    const dLat = (station[4] - pumpFix.lat) * rad, dLng = (station[5] - pumpFix.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(pumpFix.lat * rad) * Math.cos(station[4] * rad) * Math.sin(dLng / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
    pumpDistances.set(station, km);
    return km;
  }

  function trip() {
    switch (state.sample) {
      case "nohistory": return {liters: null, km: null, label: "חסר תדלוק מלא לחישוב הטווח"};
      case "offline": return {liters: 20, km: null, label: "לפי הרגלי נסיעה · אין מדידת GPS זמינה"};
      case "gps-gap": return {liters: 18, km: 16, label: "קליטת GPS חלקית · האומדן משלב גם הרגלי נסיעה"};
      case "after-fill": return {liters: 50, km: 0, label: "לפי התדלוק המלא שהושלם"};
      case "low": return {liters: 10, km: 42, label: "מתחת לסף הדלק הנמוך · לפי מרחק והרגלי נסיעה"};
      default: return {liters: 20, km: 42, label: "לפי מרחק והרגלי נסיעה"};
    }
  }
  function distanceRow() {
    const current = trip();
    return factLine("מרחק שנקלט היום בטלפון", current.km === null ? "—" : reading(current.km, "ק״מ"), current.label);
  }
  function reminderRow() {
    const muted = state.sample === "muted";
    return factLine("התראה בטלפון בכניסה לרכב", muted ? "כבויה" : "פעילה",
      muted ? "אפשר להפעיל בחשבון בטלפון ולאשר התראות ב־Android" : "כשיש תזכורת שמגיעה, עד פעם ביום לרכב הזה");
  }
  function parkedButton() {
    if (!isParked()) return "";
    return routeBtn("parked", pump() ? "רישום בעצירה · " + pump() : "רישום בעצירה", "park");
  }
  function drafts() {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key()) || "[]");
      if (Array.isArray(stored)) return memory.get(key()) ?? stored;
    } catch { /* The demo still works when browser storage is disabled. */ }
    return memory.get(key()) ?? [];
  }
  function mark(kind) {
    if (!isParked() || !Object.hasOwn(kinds, kind)) return;
    const rows = drafts(), last = rows.at(-1), now = Date.now();
    if (last?.kind === kind && now >= last.at && now - last.at < 10_000 || rows.length >= 64) return;
    const updated = [...rows, {kind, at: now}];
    memory.set(key(), updated);
    try { sessionStorage.setItem(key(), JSON.stringify(updated)); } catch { /* See drafts(). */ }
  }
  function parkedPage() {
    const head = heading("רישום בעצירה", isParked() ? "יומן הרכב" : "בזמן נהיגה");
    if (!isParked()) return sheet(head, layer("editorial-lead", empty("הרישום ייפתח בחניה",
      "כשהרכב בחניה אפשר לסמן עצירה ולהשלים את הפרטים בטלפון.")));
    const stop = pump(), rows = drafts(), last = rows.at(-1);
    const editor = layer("analytic-panel", sectionTitle(stop ? "התחנה שזוהתה" : "מה תרצה לרשום?", stop) +
      actions(act("mark-fillup", "תדלוק חדש", "fuel", "primary"), act("mark-expense", "סימון הוצאה", "receipt"),
        act("mark-issue", "סימון תקלה", "bell")) +
      source(stop ? "שם התחנה יתווסף לטיוטה." : "אפשר לבחור תחנה בהשלמת הרישום בטלפון."));
    const status = last && Object.hasOwn(kinds, last.kind) ? "טיוטת " + kinds[last.kind] + " נשמרה" : "עדיין אין טיוטות";
    const result = state.sample === "after-fill"
      ? factLine("צריכה בתדלוק המלא האחרון", reading(segment.eff, "ק״מ/ל׳", 1), "ממוצע אישי " + average + " ק״מ לליטר")
      : "";
    const journal = layer("analytic-list", sectionTitle("להשלמה בטלפון") +
      '<div role="status" aria-live="polite">' + factLine(status, reading(rows.length, rows.length === 1 ? "טיוטה" : "טיוטות")) + '</div>' +
      source(rows.length >= 64 ? "היומן הזמני מלא. יש להשלים טיוטות בחשבון בטלפון." : "פותחים חשבון ← רישום בעצירה ומשלימים את הפרטים.") + result);
    return sheet(head, split(editor, journal, "report-spread"), "parked-page");
  }
  return {trip, kilometers, activeFix, distanceRow, reminderRow, parkedButton, parkedPage, mark};
};
