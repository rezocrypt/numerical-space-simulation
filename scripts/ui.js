// ================= Control dock =================
// One panel for every interface. Loaded after script.js (needs engine, history, BATCH,
// predictOn, onLaunchClick, simContext) and index.html (objects, orbitLines, followed, ...).
//
//   Clock    simulation date and elapsed time (always visible)
//   SIM      dt, BATCH, G, reset
//   VIEW     object list: click = fly to & follow, 👁 = keep in view, release view
//   ORBITS   ellipse prediction on/off, clear orbits / history
//   Launch   rocket shooting simulation
//
// Keys: H = collapse/expand dock, 1/2/3 = switch tab, Esc = release view.
// This file only builds the interface: every control calls the same setters as before.

(function controlDock() {
  // ---------- Style ----------
  const style = document.createElement("style");
  style.textContent = `
    #dock {
      --c: #0f0; --dim: #0f07; --line: #0f03;
      position: fixed; top: 10px; right: 10px; z-index: 9999;
      width: 300px; max-height: calc(100vh - 20px);
      display: flex; flex-direction: column;
      background: #000c; color: var(--c); border: 1px solid var(--c);
      font: 13px monospace; text-shadow: 0 0 6px var(--c);
      user-select: none;
    }
    #dock button { font: inherit; color: inherit; text-shadow: inherit; cursor: pointer; }

    .dock-head { display: flex; align-items: center; justify-content: space-between;
                 padding: 6px 10px; border-bottom: 1px solid var(--line); }
    .dock-head span { letter-spacing: .1em; }
    .dock-collapse { background: none; border: none; padding: 0 4px; }

    #sim-clock { padding: 6px 10px; text-align: right; white-space: pre;
                 border-bottom: 1px solid var(--line); }

    .dock-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
    #dock.collapsed .dock-body { display: none; }
    #dock.collapsed #sim-clock { border-bottom: none; }

    .dock-tabs { display: flex; }
    .dock-tab { flex: 1; padding: 6px 0; background: none; border: none;
                border-bottom: 1px solid var(--line); color: var(--dim) !important; }
    .dock-tab.active { color: var(--c) !important; border-bottom-color: var(--c); }

    .dock-page { display: none; flex: 1; min-height: 0; overflow-y: auto;
                 padding: 8px 10px; scrollbar-color: var(--c) #000; }
    .dock-page.active { display: block; }

    .dock-btn { background: #000; border: 1px solid var(--c); padding: 0 8px; }
    .dock-btn:hover { background: #0f02; }
    .dock-btn.wide { width: 100%; margin-top: 6px; padding: 6px; }

    .grp { margin-bottom: 10px; border: 1px solid var(--line); }
    .grp-head { display: flex; align-items: center; gap: 6px; padding: 5px 8px; cursor: pointer;
                list-style: none; background: #0f01; letter-spacing: .08em; }
    .grp-head::-webkit-details-marker { display: none; }
    .grp-head::before { content: "▸"; width: 10px; }
    .grp[open] > .grp-head::before { content: "▾"; }
    .grp-head:hover { background: #0f02; }
    .grp-title { flex: 1; }

    .tag { font-size: 9px; letter-spacing: .06em; padding: 0 4px; border: 1px solid var(--dim);
           color: var(--dim); text-shadow: none; white-space: nowrap; }
    .tag.live { color: var(--c); border-color: var(--c); text-shadow: 0 0 6px var(--c); }

    .ctl { margin: 0 8px; padding: 6px 0; }
    .ctl-head { display: flex; align-items: center; gap: 6px; }
    .ctl-name { flex: 1; min-width: 0; }
    .ctl-num { width: 78px; background: #000; color: var(--c); border: 1px solid var(--line);
               font: inherit; padding: 1px 4px; text-align: right; -moz-appearance: textfield; }
    .ctl-num:focus { outline: none; border-color: var(--c); }
    .ctl-num::-webkit-inner-spin-button { display: none; }
    .ctl-unit { width: 58px; color: var(--dim); font-size: 11px; white-space: nowrap; }
    .ctl-line { display: flex; gap: 4px; align-items: center; margin-top: 4px; }
    .ctl-line input { flex: 1; min-width: 0; accent-color: var(--c); }

    .obj-row { display: flex; align-items: center; gap: 8px; padding: 3px;
               cursor: pointer; border: 1px solid transparent; }
    .obj-row:hover { background: #0f01; }
    .obj-row.followed { border-color: var(--c); }
    .obj-row span:first-of-type { flex: 1; }
    .obj-eye { padding: 2px 4px; border: 1px solid transparent; }
    .obj-eye.on { border-color: var(--c); }

    .dock-hint { margin-top: 10px; color: var(--dim); font-size: 11px; line-height: 1.5; }

    .dock-foot { padding: 8px 10px; border-top: 1px solid var(--line); }
    .dock-launch { width: 100%; padding: 8px; font-weight: 600 !important; font-size: 14px !important; }
    .launch-status { display: none; margin-bottom: 8px; font-size: 11px; line-height: 1.5; white-space: pre-line; }
    .launch-status.on { display: block; }
    .dock-launch.busy { animation: dock-pulse 1.2s ease-in-out infinite; }
    @keyframes dock-pulse { 50% { background: #0f03; } }

    .pick-row { display: flex; gap: 6px; margin-bottom: 8px; }
    .pick { position: relative; flex: 1; min-width: 0; }
    .pick-label { color: var(--dim); font-size: 11px; letter-spacing: .08em; margin-bottom: 2px; }
    .pick-btn { width: 100%; display: flex; align-items: center; gap: 6px; padding: 2px 6px; text-align: left; }
    .pick-btn:disabled { opacity: .45; cursor: default; }
    .pick-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pick canvas { width: 24px; height: 24px; flex: none; }
    .pick-list { display: none; position: absolute; left: 0; right: 0; bottom: 100%; margin-bottom: 2px;
                 max-height: 50vh; overflow-y: auto; background: #000; border: 1px solid var(--c);
                 z-index: 1; scrollbar-color: var(--c) #000; }
    .pick.open .pick-list { display: block; }
    .pick-opt { display: flex; align-items: center; gap: 6px; padding: 2px 6px; cursor: pointer;
                border: 1px solid transparent; }
    .pick-opt:hover { background: #0f02; }
    .pick-opt.selected { border-color: var(--c); }
  `;
  document.head.appendChild(style);

  // ---------- Small DOM helpers ----------
  const h = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const button = (text, fn, cls = "dock-btn wide") => {
    const b = h("button", cls, text);
    b.onclick = () => fn(b);
    return b;
  };

  // ---------- Skeleton ----------
  const dock = h("div"); dock.id = "dock";
  const head = h("div", "dock-head");
  const collapseBtn = h("button", "dock-collapse", "▾");
  collapseBtn.title = "Collapse / expand (H)";
  head.append(h("span", "", "CONTROL"), collapseBtn);

  const clock = document.getElementById("sim-clock");   // created by simClock() in other.js
  const body = h("div", "dock-body");
  const tabs = h("div", "dock-tabs");
  const foot = h("div", "dock-foot");

  dock.append(head);
  if (clock) dock.append(clock);
  dock.append(body);
  body.append(tabs);
  document.body.appendChild(dock);

  // ---------- Saved settings (browser localStorage, kept between visits) ----------
  // setting(key, default, apply, valid): registers a setting and applies the saved value, if any.
  // save(key, value): called whenever the user changes a setting.
  // resetSettings(): every setting back to its default, saved values erased.
  const STORE_KEY = "n-bodies.dock-settings.v1";
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { stored = {}; }
  const settings = [];
  const save = (key, v) => {
    stored[key] = v;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(stored)); } catch {}
  };
  function setting(key, def, apply, valid = () => true) {
    settings.push({ key, def, apply });
    if (key in stored && valid(stored[key])) apply(stored[key]);
  }
  function resetSettings() {
    for (const st of settings) st.apply(st.def);
    stored = {};
    try { localStorage.removeItem(STORE_KEY); } catch {}
  }

  const setCollapsed = v => {
    dock.classList.toggle("collapsed", v);
    collapseBtn.textContent = v ? "▸" : "▾";
  };
  const toggleCollapsed = () => {
    setCollapsed(!dock.classList.contains("collapsed"));
    save("collapsed", dock.classList.contains("collapsed"));
  };
  collapseBtn.onclick = toggleCollapsed;

  // ---------- Tabs ----------
  const pages = {};
  let activeTab = null;

  function addTab(name) {
    const tab = h("button", "dock-tab", name);
    const page = h("div", "dock-page");
    tab.onclick = () => { showTab(name); save("tab", name); };
    tabs.append(tab);
    body.append(page);
    pages[name] = { tab, page };
    return page;
  }
  function showTab(name) {
    activeTab = name;
    for (const [n, p] of Object.entries(pages)) {
      p.tab.classList.toggle("active", n === name);
      p.page.classList.toggle("active", n === name);
    }
  }

  // ================= SIM: gravity engine settings =================
  const simPage = addTab("SIM");
  const sim = engine;
  const G0 = sim.G;

  // ---------- Building blocks ----------
  // addGroup(): collapsible block with a title, an optional badge and one line saying what it is for.
  // control(): name (+ badge), number box with unit, slider with − / +, a live note and a short help line.
  //   log = true: log-scale slider, − / + jump to the previous / next round value (… 1, 2, 5, 10 …)
  //   log = false: linear slider, − / + move by `step`
  // Badges: LIVE = takes effect immediately, NEXT LAUNCH = read when 🚀 LAUNCH is pressed,
  //         DISPLAY ONLY = changes only what is shown, never the physics.
  const NICE = [];
  for (let k = -3; k <= 8; k++) for (const m of [1, 2, 5]) NICE.push(+(m * 10 ** k).toPrecision(1));
  const twoDigits = v => { const e = 10 ** (Math.floor(Math.log10(v)) - 1); return +(Math.round(v / e) * e).toPrecision(2); };
  const badge = t => {
    const b = h("span", "tag" + (t === "LIVE" ? " live" : ""), t);
    b.title = t === "LIVE" ? "Takes effect immediately" : "Used on the next 🚀 LAUNCH";
    return b;
  };

  let group = simPage;
  function addGroup(title, tag, desc) {
    const d = h("details", "grp");
    d.open = true;
    const sum = h("summary", "grp-head");
    sum.append(h("span", "grp-title", title));
    if (tag) sum.append(badge(tag));
    sum.title = desc;                                   // explanation on hover, not on screen
    d.append(sum);
    simPage.append(d);
    group = d;
  }

  function control({ key, label, tag, unit = "", help = "", min, max, get, set, note = () => "",
                     log = true, int = true, step = 1 }) {
    const box = h("div", "ctl");

    const top = h("div", "ctl-head");
    const name = h("span", "ctl-name", label);
    const num = h("input", "ctl-num");
    num.type = "number"; num.min = min; num.max = max; num.step = int ? 1 : "any";
    top.append(name);
    if (tag) top.append(badge(tag));
    top.append(num, h("span", "ctl-unit", unit));

    const line = h("div", "ctl-line");
    const minus = h("button", "dock-btn", "−");
    const plus = h("button", "dock-btn", "+");
    const input = h("input");
    const RES = 1000, f = log ? Math.log : x => x, lo = f(min), hi = f(max);
    input.type = "range"; input.min = 0; input.max = RES; input.step = 1;
    line.append(minus, input, plus);

    box.append(top, line);

    const round = v => int ? Math.round(v) : log ? +v.toPrecision(3) : +(Math.round(v / step) * step).toFixed(6);
    const refresh = () => {
      const v = get();
      input.value = Math.round((f(v) - lo) / (hi - lo) * RES);
      num.value = v;
      box.title = [note(v), help].filter(Boolean).join("\n");   // explanation on hover only
    };
    const setValue = v => { set(Math.min(max, Math.max(min, round(v)))); refresh(); };
    const apply = v => {                                // user change: set and remember
      if (!Number.isFinite(v)) return refresh();
      setValue(v);
      save(key, get());
    };
    input.oninput = () => {
      const x = lo + input.value / RES * (hi - lo);
      apply(log ? twoDigits(Math.exp(x)) : x);
    };
    num.onchange = () => apply(+num.value);
    minus.onclick = () => apply(log ? ([...NICE].reverse().find(n => n < get()) ?? min) : get() - step);
    plus.onclick = () => apply(log ? (NICE.find(n => n > get()) ?? max) : get() + step);

    group.append(box);
    refresh();
    setting(key, get(), setValue, v => Number.isFinite(v) && v >= min && v <= max);
    return refresh;
  }

  const duration = s => s < 60 ? `${+s.toPrecision(3)} s` : s < 3600 ? `${+(s / 60).toFixed(1)} min`
    : s < 86400 ? `${+(s / 3600).toFixed(1)} h` : `${+(s / 86400).toFixed(2)} days`;
  const lengthText = v => v < 1000 ? `${v} m` : `${+(v / 1000).toPrecision(3)} km`;

  // ---------- Solar system ----------
  addGroup("SOLAR SYSTEM", null, "How the planets move on screen right now.");
  let refreshBatch = () => {};
  control({
    key: "sim.dt",
    label: "Time step", unit: "s", min: 1, max: 86400, get: () => dt,
    set: v => { setSimDt(v); refreshBatch(); },
    note: v => `= ${duration(v)} of simulated time per step`,
    help: "Smaller = more accurate orbits but slower motion. Restarts the dashed orbit fits."
  });
  refreshBatch = control({
    key: "sim.batch",
    label: "Speed", unit: "steps/tick", min: 1, max: 2000, get: () => BATCH, set: v => (BATCH = v),
    note: v => `→ ${duration(v * dt)} pass every tick`,
    help: "Steps per update tick (ticks run as fast as the browser allows, up to ~250/s).\nHigher = faster simulation. Accuracy stays the same."
  });
  control({
    key: "sim.gravity",
    label: "Gravity", unit: "× G", min: 0.5, max: 2, step: 0.01, log: false, int: false,
    get: () => +(sim.G / G0).toFixed(2), set: v => (sim.G = v * G0),
    note: () => `G = ${sim.G.toExponential(4)} m³/(kg·s²)`,
    help: "Strength of gravity. 1 = the real universe."
  });

  // ---------- Launch ----------
  addGroup("LAUNCH", null,
    "Settings for the path search that runs when you press 🚀 LAUNCH.");
  control({
    key: "launch.dt",
    label: "Time step", tag: "NEXT", unit: "s", min: 1, max: 86400,
    get: () => launchDt, set: v => (launchDt = v),
    note: v => `= ${duration(v)} per step of each test flight`,
    help: "Smaller = more accurate path but a slower search."
  });
  control({
    key: "launch.batch",
    label: "Speed", tag: "LIVE", unit: "steps/f", min: 1, max: 5000,
    get: () => launchBatch,
    set: v => {
      launchBatch = v;
      if (activeShooter) activeShooter.BATCH = v;   // display only: steps per screen update
    },
    note: v => `→ ${duration(v * launchDt)} of flight drawn per frame`,
    help: "How fast the test flights are animated. Can be changed during the search."
  });
  control({
    key: "launch.precision",
    label: "Precision", tag: "NEXT", unit: "m", min: 10, max: 1e8,
    get: () => launchEpsilon, set: v => (launchEpsilon = v),
    note: v => `search stops when the miss is under ${lengthText(v)}`,
    help: "Smaller = closer to the target, but more test flights."
  });

  // ---------- Arrival replay ----------
  addGroup("REPLAY", null,
    "Playback of the found path after the search. Changes only the speed of the show.");
  control({
    key: "replay.cruise",
    label: "Cruise", unit: "s/f", min: 60, max: 864000,
    get: () => replayCruiseDt, set: v => (replayCruiseDt = v),
    note: v => `${duration(v)} of flight per frame`,
    help: "Speed of the long trip between the planets."
  });
  control({
    key: "replay.arrival",
    label: "Arrival", unit: "s/f", min: 0.001, max: 600, int: false,
    get: () => replayArrivalDt, set: v => (replayArrivalDt = v),
    note: v => `${+(v * 60).toPrecision(3)}× real time`,
    help: "Speed near the target planet. Smaller = slower, more dramatic arrival."
  });

  group = simPage;
  const resetBtn = button("⟲ RESET ALL SETTINGS", () => {
    if (confirm("Reset every setting to its default?")) resetSettings();
  });
  resetBtn.title = "Every setting back to default (sliders, orbits, launch planets, tab). Saved settings are erased.";
  simPage.append(button("↺ RESTART", () => location.reload()), resetBtn);

  // ================= VIEW: objects and camera =================
  const viewPage = addTab("VIEW");
  viewPage.append(button("RELEASE VIEW", () => { followed = flyTo = eyeTarget = null; eyeZoom = 1; }));
  const list = h("div");
  list.style.marginTop = "8px";
  viewPage.append(list);
  const viewHint = h("div", "dock-hint");
  viewPage.append(viewHint);
  viewHint.innerHTML = "Click a row (or an object in space) to fly to it.<br>" +
    "👁 keeps that object in view while following.<br>" +
    "📷 opens a sky cam window from that object's atmosphere.<br>Esc releases the view.<br><br>" +
    "Wheel or Shift+↑↓: zoom<br>↑↓←→: pan (orbit while following), hold to speed up";

  // One shared mini renderer, drawn into a small 2D canvas per row
  const N = 40;
  const mini = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  mini.setPixelRatio(2);
  mini.setSize(N, N);
  const sc = new THREE.Scene();
  sc.add(new THREE.AmbientLight(0xffffff, 0.7));
  const light = new THREE.DirectionalLight(0xffffff, 1);
  light.position.set(3, -2, 2);
  sc.add(light);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  cam.up.set(0, 0, 1);
  cam.position.set(0, -3, 1.2);
  cam.lookAt(0, 0, 0);

  const rows = {};

  function addObjectRow(name, o) {
    const clone = o.mesh.clone(true);              // copy of the real model (or the plain sphere)
    clone.position.set(0, 0, 0);
    clone.quaternion.identity();
    clone.scale.setScalar(1);
    clone.children.filter(c => c.isSprite).forEach(c => clone.remove(c));   // no Sun glow

    const sph = new THREE.Box3().setFromObject(clone).getBoundingSphere(new THREE.Sphere());
    clone.position.sub(sph.center);                // center it and fit it to the frame
    const model = new THREE.Group();
    model.add(clone);
    model.scale.setScalar(1 / sph.radius);
    model.visible = false;
    sc.add(model);

    const row = h("div", "obj-row");
    const cv = h("canvas");
    cv.width = cv.height = N * 2;
    cv.style.cssText = `width:${N}px;height:${N}px`;

    const eye = h("span", "obj-eye", "👁");
    eye.title = "Keep this object in view";
    eye.onclick = e => {
      e.stopPropagation();                         // do not trigger the row's follow click
      eyeTarget = eyeTarget === o ? null : o;
    };

    const camBtn = h("span", "obj-eye", "📷");
    camBtn.title = "Sky cam: view from this object's atmosphere";
    camBtn.onclick = e => { e.stopPropagation(); toggleSkyCam(name); };

    row.append(cv, h("span", "", name), camBtn, eye);
    row.onclick = () => { followed = o; flyTo = o.R ? o.R * FOLLOW_RADII : FOLLOW_DISTANCE; };
    list.append(row);

    rows[name] = { o, model, ctx: cv.getContext("2d"), row, eye, camBtn };
  }

  // ================= ORBITS: ellipse prediction =================
  const orbitPage = addTab("ORBITS");
  const clearOrbits = () => Object.keys(orbitLines).forEach(n => clearOrbit(n));
  const clearHistory = () => history.forEach(hh => { hh.length = 0; });

  const setPredict = v => {
    predictOn = v;
    if (!predictOn) clearOrbits();
    predictBtn.textContent = "PREDICTION: " + (predictOn ? "ON" : "OFF");
  };
  const predictBtn = button("", () => { setPredict(!predictOn); save("predict", predictOn); });
  setPredict(predictOn);
  setting("predict", predictOn, setPredict, v => typeof v === "boolean");
  orbitPage.append(
    predictBtn,
    button("CLEAR ORBITS", clearOrbits),
    button("CLEAR ORBITS + HISTORY", () => { clearHistory(); clearOrbits(); })
  );
  const orbitHint = h("div", "dock-hint");
  orbitHint.textContent = "Dashed lines are ellipses fitted to each body's recent path.";
  orbitPage.append(orbitHint);

  // ================= Footer: launch / target planets and launch =================
  const drawThumb = (model, ctx) => {
    model.visible = true;
    mini.render(sc, cam);
    model.visible = false;
    ctx.clearRect(0, 0, N * 2, N * 2);
    ctx.drawImage(mini.domElement, 0, 0);
  };
  const thumbCanvas = () => { const c = h("canvas"); c.width = c.height = N * 2; return c; };
  const planetNames = () => Object.keys(rows).filter(n => BODIES[rows[n].o.id] && n !== "Sun");
  const pickers = [];

  // Dropdown with model thumbnails. Choosing the planet already picked on the other side swaps them.
  function picker(label, get, set) {
    const box = h("div", "pick");
    const btn = h("button", "dock-btn pick-btn");
    const cv = thumbCanvas(), ctx = cv.getContext("2d");
    const name = h("span", "pick-name");
    btn.append(cv, name, h("span", "", "▾"));
    const list = h("div", "pick-list");
    box.append(h("div", "pick-label", label), btn, list);

    let opts = [];
    const p = {
      box,
      close() { box.classList.remove("open"); list.innerHTML = ""; opts = []; },
      open() {
        pickers.forEach(q => q.close());
        for (const n of planetNames()) {
          const opt = h("div", "pick-opt");
          const c = thumbCanvas();
          opt.append(c, h("span", "pick-name", n));
          opt.classList.toggle("selected", n === get());
          opt.onclick = e => { e.stopPropagation(); set(n); save("route", [launchFrom, launchTo]); p.close(); };
          list.append(opt);
          opts.push({ name: n, ctx: c.getContext("2d") });
        }
        box.classList.add("open");
      },
      update(busy) {
        btn.disabled = busy;
        if (busy && opts.length) p.close();
        name.textContent = get();
        const r = rows[get()];
        if (r) drawThumb(r.model, ctx); else ctx.clearRect(0, 0, N * 2, N * 2);
        for (const o of opts) if (rows[o.name]) drawThumb(rows[o.name].model, o.ctx);
      }
    };
    btn.onclick = () => box.classList.contains("open") ? p.close() : p.open();
    pickers.push(p);
    return p;
  }

  const pickFrom = picker("FROM", () => launchFrom,
    n => { if (n === launchTo) launchTo = launchFrom; launchFrom = n; });
  const pickTo = picker("TO", () => launchTo,
    n => { if (n === launchFrom) launchFrom = launchTo; launchTo = n; });
  const isPlanet = n => typeof n === "string" && n in BODIES && n !== "Sun";
  setting("route", [launchFrom, launchTo], ([a, b]) => { launchFrom = a; launchTo = b; },
    v => Array.isArray(v) && isPlanet(v[0]) && isPlanet(v[1]) && v[0] !== v[1]);
  addEventListener("pointerdown", e => pickers.forEach(p => { if (!p.box.contains(e.target)) p.close(); }));

  const pickRow = h("div", "pick-row");
  pickRow.append(pickFrom.box, pickTo.box);

  const replaying = () => simContext === "arrival replay" && typeof replay !== "undefined";
  const computing = () => simContext === "rocket shooting simulation";
  const launchBtn = button("🚀 LAUNCH",
    () => replaying() ? replay.skip() : computing() ? skipLaunch() : onLaunchClick(),
    "dock-btn dock-launch");

  // Search progress (only while the trajectory is computed): miss distance of the test flights, m
  const launchStatus = h("div", "launch-status");
  const meters = v => Math.round(v).toLocaleString("en-US").replace(/,/g, " ") + " m";
  foot.append(pickRow, launchStatus, launchBtn);
  body.append(foot);

  // ---------- Keyboard ----------
  const tabNames = Object.keys(pages);
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === "Escape") pickers.forEach(p => p.close());
    if (e.code === "KeyH") toggleCollapsed();
    const n = +e.key;
    if (n >= 1 && n <= tabNames.length) {
      if (dock.classList.contains("collapsed")) toggleCollapsed();
      showTab(tabNames[n - 1]);
      save("tab", tabNames[n - 1]);
    }
  });

  showTab("SIM");
  setting("tab", "SIM", showTab, v => v in pages);
  setting("collapsed", false, setCollapsed, v => typeof v === "boolean");

  // ---------- Per-frame UI refresh ----------
  (function loop() {
    requestAnimationFrame(loop);

    const busy = simContext !== "solar system";
    launchBtn.classList.toggle("busy", busy);
    launchBtn.textContent = !busy
        ? (performance.now() - launchFailedAt < 5000 ? "⚠ LAUNCH FAILED (see console)" : "🚀 LAUNCH")
      : replaying() ? (replay.label || "⏭ SKIP REPLAY")
      : !computing() ? "⏳ STOPPING SEARCH…"
      : launchProgress?.bestV ? "⏭ STOP & USE BEST"
      : "✖ STOP (no result yet)";

    const p = computing() ? launchProgress : null;
    launchStatus.classList.toggle("on", !!p);
    if (p) launchStatus.textContent = p.flights
      ? `best miss  ${meters(p.best)}\nlast miss  ${meters(p.last)}\ngoal       ${meters(p.goal)} · ${p.flights} flights`
      : `computing first test flight…\ngoal       ${meters(p.goal)}`;

    for (const name in objects) if (!rows[name]) addObjectRow(name, objects[name]);   // new objects appear automatically

    if (dock.classList.contains("collapsed")) return;   // no previews while hidden
    for (const r of Object.values(rows)) r.model.rotation.z += 0.02;
    pickers.forEach(p => p.update(busy));

    if (activeTab !== "VIEW") return;
    for (const [n, r] of Object.entries(rows)) {
      drawThumb(r.model, r.ctx);
      r.row.classList.toggle("followed", followed === r.o);
      r.eye.classList.toggle("on", eyeTarget === r.o);
      r.camBtn.classList.toggle("on", skyCamOpen(n));
    }
  })();
})();
