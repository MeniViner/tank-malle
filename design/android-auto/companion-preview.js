// Shared by the two interactive design studies. All trips, stops and prices here are fixtures.
window.createCompanionPreview = function ({family, state, stationName, segment, average, ui}) {
  const {act, actions, empty, factLine, heading, layer, reading, routeBtn, sectionTitle, sheet, source, split} = ui;
  const kinds = {fillup: "תדלוק", expense: "הוצאה", issue: "תקלה"};
  const memory = new Map();
  const isParked = () => state.mode === "park";
  const key = () => "tank-design-stops/" + family + "/" + state.sample;
  const pump = () => state.sample === "at-pump" ? stationName : "";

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
      '<div role="status" aria-live="polite">' + factLine(status, reading(rows.length, "טיוטות")) + '</div>' +
      source(rows.length >= 64 ? "היומן הזמני מלא. יש להשלים טיוטות בחשבון בטלפון." : "פותחים חשבון ← רישום בעצירה ומשלימים את הפרטים.") + result);
    return sheet(head, split(editor, journal, "report-spread"), "parked-page");
  }
  return {trip, distanceRow, reminderRow, parkedButton, parkedPage, mark};
};
