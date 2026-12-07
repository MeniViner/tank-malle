(() => {
  const byId = (id) => document.getElementById(id);
  const data = window.screenReview;
  const views = {
    house: [
      "בית הרכב",
      "העיצוב הנבחר ב־Open Design. פותחים מסך כדי ללחוץ על הכפתורים ולנסות תרחיש, חניה או נסיעה.",
    ],
    native: [
      "מה זמין ב־Android Auto",
      "אפשר לעבור בין מפת התחנות, חיפוש תחנה, פרטי הרכב ורישום עצירה עם נתוני דוגמה. ברכב, Android Auto מתאים את המפה ואת התפריטים לגודל המסך.",
    ],
    phone: [
      "האפליקציה בטלפון",
      "צילומים מתוך האפליקציה ברוחב 390 פיקסלים, עם חשבון בדיקה. לכל צילום יש מצב יום ולילה. במסכים עם המשך אפשר לבחור פעולה ולראות את השלב הבא.",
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
  function setURL(item, replace = false, depth) {
    const address = url();
    address.searchParams.set("view", view);
    address.hash = item ? item.id : "";
    const entry = {
      depth: depth ?? (item ? (replace ? (history.state?.depth || 0) : 1) : 0),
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
    byId("count").textContent =
      list.length + (view === "house" ? " מסכים" : " מסכים ומצבים");
    for (const category of new Set(list.map((item) => item.group))) {
      const section = create("section", undefined, "section"),
        cards = create("div", undefined, "cards");
      section.append(create("h2", category), cards);
      catalog.append(section);
      for (const item of list.filter((item) => item.group === category)) {
        const button = create("button", undefined, "card");
        if (view !== "native") {
          const thumb = create("span", undefined, "thumb");
          const img = create("img");
          img.loading = "lazy";
          img.alt = "";
          if (item.thumb) img.className = "thumb-" + item.thumb;
          img.src = photo(item);
          thumb.append(img);
          button.append(thumb);
        }
        const caption = create("span", item.title, "caption"),
          arrow = create("span", "‹", "arr");
        arrow.setAttribute("aria-hidden", "true");
        caption.append(arrow);
        button.append(caption);
        if (view === "native") {
          const summary = create("span", item.rows.map(([title]) => title).join(" · "), "summary");
          button.setAttribute("aria-label", item.title);
          button.append(summary);
        }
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
    byId("launch-house").hidden = view === "phone";
    byId("launch-phone").hidden = view !== "phone";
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
  function follow(target) {
    if (!history.state?.depth) {
      setURL(null, true, 0);
      setURL(current, false, 1);
    }
    setURL(target, false, history.state.depth + 1);
    openItem(target, false);
    byId("screen-name").focus({ preventScroll: true });
  }
  function renderStage() {
    stage.replaceChildren();
    stage.scrollTop = 0;
    const flow = byId("flow");
    flow.replaceChildren();
    flow.hidden = view !== "phone" || !current.links?.length;
    if (!flow.hidden) {
      flow.append(create("h3", "המשך הפעולה"));
      for (const [id, label] of current.links) {
        const target = all().find(item => item.id === id);
        if (!target) continue;
        const action = create("button", label);
        action.type = "button";
        action.onclick = () => follow(target);
        flow.append(action);
      }
    }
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
      const frame = create("div", undefined, "phone-frame");
      frame.append(img);
      for (const [id, box] of Object.entries(current.targets || {})) {
        const target = all().find(item => item.id === id);
        const label = current.links?.find(([key]) => key === id)?.[1];
        if (!target || !label) continue;
        const button = create("button", undefined, "photo-target");
        button.type = "button";
        button.setAttribute("aria-label", label);
        button.title = label;
        const [x, y, w, h] = box;
        Object.assign(button.style, { left: x + "%", top: y + "%", width: w + "%", height: h + "%" });
        button.onclick = () => follow(target);
        frame.append(button);
      }
      stage.append(frame);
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
      panel.append(create("p", "פירוט התוכן · " + nativeLabels[current.type], "tpl"));
      if (current.heading && current.heading !== current.title)
        panel.append(create("h3", current.heading));
      const rows = create("div", undefined, "native-rows");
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
    if (group && group !== item.group) {
      group = "";
      byId("group").value = "";
      renderCatalog();
    }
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
    if (history.state?.depth) history.go(-history.state.depth);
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
