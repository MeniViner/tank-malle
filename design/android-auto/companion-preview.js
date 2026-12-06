// Shared by the two interactive design studies. All trips, stops and prices here are fixtures.
window.createCompanionPreview = function ({family, state, pumpStation, segment, average, ui}) {
  const {act, actions, appIcon, atStation, brand, dateLabel, distance, empty, esc, factLine, heading, label, layer, perLiter, reading, routeBtn, sectionTitle, sheet, shortAddress, source, split} = ui;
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
    const draft = {kind, at: now};
    if (pump()) draft.stationId = pumpStation[0];
    const updated = [...rows, draft];
    memory.set(key(), updated);
    try { sessionStorage.setItem(key(), JSON.stringify(updated)); } catch { /* See drafts(). */ }
  }
  function parkedPage() {
    const head = heading("רישום בעצירה", isParked() ? "יומן הרכב" : "בזמן נהיגה");
    if (!isParked()) return sheet(head, layer("editorial-lead", empty("הרישום ייפתח בחניה",
      "כשהרכב בחניה אפשר לסמן עצירה ולהשלים את הפרטים בטלפון.")));
    const stop = pump(), rows = drafts(), last = rows.at(-1);
    const identity = stop
      ? label("התחנה שזוהתה", "pin") + sectionTitle(stop) + source(shortAddress(pumpStation) + " · " + distance(pumpStation))
      : sectionTitle("מה תרצה לרשום?") + source("אפשר לבחור תחנה בהשלמת הרישום בטלפון.");
    const previous = stop ? atStation(pumpStation)[0] : null;
    const previousPrice = previous
      ? '<div class="stop-last-price"><span>שילמת כאן ב־' + esc(dateLabel(previous.day)) + '</span><strong>' +
        perLiter(previous.price) + ' <small>לליטר</small></strong></div>'
      : "";
    const editor = layer("stop-entry", '<div class="stop-heading"><div class="stop-identity">' + identity +
      '</div>' + (stop ? brand(pumpStation) : "") + '</div>' + previousPrice +
      actions(act("mark-fillup", "תדלוק חדש", "fuel", "primary"), act("mark-expense", "סימון הוצאה", "receipt"),
        act("mark-issue", "סימון תקלה", "wrench")));
    const saved = last && Object.hasOwn(kinds, last.kind);
    const status = saved ? "טיוטת " + kinds[last.kind] + " נשמרה" : "עדיין אין טיוטות";
    const station = saved && last.stationId === pumpStation[0] ? source(pumpStation[1]) : "";
    const count = saved ? '<span class="draft-count">' + reading(rows.length, rows.length === 1 ? "טיוטה" : "טיוטות") + '</span>' : "";
    const feedback = '<div class="draft-feedback" role="status" aria-live="polite" aria-atomic="true">' +
      '<span class="draft-symbol">' + appIcon(saved ? "check" : "receipt") + '</span>' +
      '<div><strong>' + esc(status) + '</strong>' + station + '</div>' + count + '</div>';
    const result = state.sample === "after-fill"
      ? factLine("צריכה בתדלוק המלא האחרון", reading(segment.eff, "ק״מ/ל׳", 1), "ממוצע אישי " + average + " ק״מ לליטר")
      : "";
    const nextStep = rows.length >= 64 ? "יומן ההדמיה מלא." : "בטלפון, בוחרים ״רישום בעצירה״ בתפריט ״חשבון״.";
    const journal = layer("stop-queue", sectionTitle("להשלמה בטלפון") + feedback + result + source(nextStep));
    return sheet(head, split(editor, journal, "parked-layout"), "parked-page");
  }
  function viewUrl(hash) {
    const url = new URL(location.href);
    // A file opened directly can use fragments for history without changing its query.
    if (url.protocol !== "file:") {
      if (state.sample === "city") url.searchParams.delete("scenario");
      else url.searchParams.set("scenario", state.sample);
      if (isParked()) url.searchParams.set("park", "1");
      else url.searchParams.delete("park");
    }
    url.hash = hash;
    return url.href;
  }
  return {trip, kilometers, activeFix, distanceRow, reminderRow, parkedButton, parkedPage, mark, viewUrl};
};
