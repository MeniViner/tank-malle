(() => {
  const byId = (id) => document.getElementById(id);
  const data = window.screenReview;
  const views = {
    house: [
      "בית הרכב",
      "העיצוב הנבחר ב־Open Design. פותחים מסך כדי ללחוץ על הכפתורים ולנסות תרחיש, חניה או נסיעה.",
    ],
    native: [
      "גרסת Android Auto",
      "תוכן התבניות בבנייה 27, עם נתוני דוגמה. מערכת הרכב קובעת את הגודל, הצבעים ופריסת המפה.",
    ],
    phone: [
      "האפליקציה בטלפון",
      "צילומים מתוך האפליקציה ברוחב 390 פיקסלים, עם חשבון בדיקה. אפשר לפתוח כל צילום ולגלול לאורכו.",
    ],
  };
  const dialog = byId("viewer"),
    stage = byId("stage");
  let view,
    group,
    current = null,
    zoom = false;
  const all = () => data[view];
  const visible = () => all().filter((item) => !group || item.group === group);
  const create = (type, text, cls) => {
    const element = document.createElement(type);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  const setOptions = (select, pairs) =>
    select.replaceChildren(
      ...pairs.map(([key, text]) => new Option(text, key)),
    );
  const scheme = () => byId("scheme").value;
  const photo = (item) =>
    "screens/" +
    (view === "house" ? "car-" + item.id : item.id + "-390-" + scheme()) +
    ".webp";
  const url = () => new URL(location.href);
  function setURL(item, replace = false) {
    const address = url();
    address.searchParams.set("view", view);
    address.hash = item ? item.id : "";
    const entry = {
      backToCatalog:
        !!item && (replace ? history.state?.backToCatalog === true : true),
    };
    if (location.protocol === "file:") {
      address.search = location.search;
      address.hash = view + (item ? "/" + item.id : "");
    }
    history[replace ? "replaceState" : "pushState"](entry, "", address);
  }
  function renderCatalog() {
    const catalog = byId("catalog");
    catalog.replaceChildren();
    catalog.className = view;
    const list = visible();
    byId("count").textContent = list.length + " מסכים";
    for (const category of new Set(list.map((item) => item.group))) {
      const section = create("section", undefined, "section"),
        cards = create("div", undefined, "cards");
      section.append(create("h2", category), cards);
      catalog.append(section);
      for (const item of list.filter((item) => item.group === category)) {
        const button = create("button", undefined, "card"),
          thumb = create("span", undefined, "thumb");
        thumb.setAttribute("aria-hidden", "true");
        if (view === "native") {
          const bar = create(
            "span",
            undefined,
            "minibar" + (item.type === "GridTemplate" ? " grid-icon" : ""),
          );
          for (const row of item.rows.slice(0, 4))
            bar.append(create("i", row[0]));
          thumb.append(bar);
        } else {
          const img = create("img");
          img.loading = "lazy";
          img.alt = "";
          img.src = photo(item);
          thumb.append(img);
        }
        const caption = create("span", item.title, "caption"),
          arrow = create("span", "‹", "arr");
        arrow.setAttribute("aria-hidden", "true");
        caption.append(arrow);
        button.append(thumb, caption);
        button.addEventListener("click", () => openItem(item));
        cards.append(button);
      }
    }
  }
  function setView(name) {
    view = Object.hasOwn(views, name) ? name : "house";
    group = "";
    byId("title").textContent = views[view][0];
    byId("description").textContent = views[view][1];
    byId("scheme-label").hidden = view !== "phone";
    for (const btn of document.querySelectorAll("[data-view]")) {
      if (btn.dataset.view === view) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
    setOptions(byId("group"), [
      ["", "כל המדורים"],
      ...Array.from(new Set(all().map((item) => item.group)), (g) => [g, g]),
    ]);
    renderCatalog();
  }
  const nativeLabels = {
    SearchTemplate: "חיפוש",
    GridTemplate: "אריחים",
    ListTemplate: "רשימה",
    PaneTemplate: "פרטי תחנה",
    PlaceListMapTemplate: "תחנות לצד מפת המערכת",
    MessageTemplate: "הודעה",
  };
  function renderStage() {
    stage.replaceChildren();
    stage.classList.remove("zoom");
    byId("zoom").hidden = view !== "house";
    byId("settings").hidden = view !== "house";
    byId("read-mode").hidden = view !== "house";
    byId("phone-light").hidden = view !== "phone";
    byId("screen-name").textContent = current.title;
    byId("origin").textContent = views[view][0];
    const items = visible(),
      index = items.indexOf(current);
    byId("position").textContent = index + 1 + " מתוך " + items.length;
    byId("prev").disabled = index <= 0;
    byId("next").disabled = index >= items.length - 1;
    if (view === "phone") {
      const img = create("img", undefined, "phone-shot");
      img.src = photo(current);
      img.alt = current.title;
      stage.append(img);
    } else if (view === "house") {
      const frame = create("iframe");
      const params = new URLSearchParams({
        preview: "1",
        scenario: byId("scenario").value,
        night: byId("lighting").value === "dark" ? "1" : "0",
        park: byId("motion").value === "park" ? "1" : "0",
      });
      frame.src = "../tank.html?" + params + "#" + current.id;
      frame.title = current.title + " · הדמיה פעילה";
      frame.className = byId("ratio").value;
      stage.classList.toggle("zoom", zoom);
      stage.append(frame);
      byId("zoom").setAttribute("aria-pressed", String(zoom));
    } else {
      const panel = create("section", undefined, "native-panel");
      panel.append(
        create("p", "תבנית מהקוד · " + nativeLabels[current.type], "tpl"),
        create("h3", current.heading || current.title),
      );
      const rows = create(
        "div",
        undefined,
        "native-rows" + (current.type === "GridTemplate" ? " icon-grid" : ""),
      );
      for (const [title, body, target] of current.rows) {
        const next = data.native.find((item) => item.id === target);
        const row = create(next ? "button" : "div", title);
        if (body) row.append(create("small", body));
        if (next)
          row.addEventListener("click", () => {
            group = "";
            byId("group").value = "";
            renderCatalog();
            openItem(next);
          });
        rows.append(row);
      }
      panel.append(rows);
      stage.append(panel);
    }
    stage.scrollTop = 0;
  }
  function openItem(item, write = true) {
    if (!item) return;
    const wasOpen = dialog.open;
    current = item;
    if (write) setURL(item, wasOpen);
    renderStage();
    if (!wasOpen) dialog.showModal();
  }
  function route() {
    const address = url();
    const parts = address.hash.slice(1).split("/");
    const localRoute =
      location.protocol === "file:" && Object.hasOwn(views, parts[0]);
    const name = localRoute
      ? parts[0]
      : address.searchParams.get("view") || "house";
    if (name !== view) setView(name);
    const item = all().find(
      (item) => item.id === (localRoute ? parts[1] : parts[0]),
    );
    if (item) openItem(item, false);
    else {
      current = null;
      if (dialog.open) dialog.close();
    }
  }
  function closeViewer() {
    if (history.state?.backToCatalog) history.back();
    else {
      current = null;
      setURL(null, true);
      dialog.close();
    }
  }
  setOptions(byId("scenario"), data.scenarios);
  byId("views").onclick = (e) => {
    const button = e.target.closest("button");
    if (!button || button.dataset.view === view) return;
    setView(button.dataset.view);
    setURL(null);
  };
  byId("group").onchange = (e) => {
    group = e.target.value;
    renderCatalog();
  };
  byId("scheme").onchange = () => {
    byId("phone-light").value = scheme();
    renderCatalog();
  };
  byId("phone-light").onchange = (e) => {
    byId("scheme").value = e.target.value;
    renderCatalog();
    renderStage();
  };
  for (const id of ["scenario", "lighting", "motion", "ratio"])
    byId(id).onchange = renderStage;
  byId("zoom").onclick = () => {
    zoom = !zoom;
    stage.classList.toggle("zoom", zoom);
    byId("zoom").setAttribute("aria-pressed", String(zoom));
  };
  byId("prev").onclick = () =>
    openItem(visible()[visible().indexOf(current) - 1]);
  byId("next").onclick = () =>
    openItem(visible()[visible().indexOf(current) + 1]);
  byId("close").onclick = closeViewer;
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeViewer();
  });
  window.addEventListener("popstate", route);
  route();
})();
