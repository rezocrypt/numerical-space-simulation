// ================= Sky cam windows =================
// A floating camera window per object, opened with the 📷 icon in the VIEW tab of the control dock.
// The camera hovers in the atmosphere of the chosen body (2 % of its radius above the surface, on the
// side where the Sun stands low over the horizon) and looks out at the horizon and the sky.
// Like the arrival cam, every body is drawn at its TRUE size here (the main view enlarges planets).
// For objects that are not bodies (rockets, satellites) the camera sits at the object itself.
//
//   drag the header: move     drag the bottom-right corner: resize     ✕: close
//   drag the picture: look around     wheel: zoom
//
// Display only: nothing here touches the simulation.

const skyCams = {};                  // object name -> open window
let skyCamZ = 10001;                 // stacking: the last touched window is on top

const skyCamOpen = name => !!skyCams[name];
const toggleSkyCam = name => skyCams[name] ? skyCams[name].close() : openSkyCam(name);

function openSkyCam(name) {
  if (!objects[name] || skyCams[name]) return;
  injectSkyCamStyle();

  // ---------- DOM ----------
  const n = Object.keys(skyCams).length;
  const win = document.createElement("div");
  win.className = "sky-cam";
  win.style.left = 10 + 30 * n + "px";
  win.style.top = Math.max(10, Math.min(260 + 30 * n, innerHeight - 300)) + "px";
  win.style.zIndex = ++skyCamZ;
  win.innerHTML = `
    <div class="sc-head"><span class="sc-title"></span><button class="sc-close" title="Close">✕</button></div>
    <div class="sc-view"></div>
    <div class="sc-foot"><span class="sc-data"></span><span class="sc-hint">drag: look · wheel: zoom</span></div>`;
  const $ = s => win.querySelector(s);
  const head = $(".sc-head"), view = $(".sc-view"), dataEl = $(".sc-data");
  $(".sc-title").textContent = `● SKY CAM · ${name.toUpperCase()}`;
  document.body.appendChild(win);

  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  view.appendChild(renderer.domElement);
  const cam = new THREE.PerspectiveCamera(60, 1, 1e-10, 5000);

  const fit = () => {
    const w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  const resizeObs = new ResizeObserver(fit);
  resizeObs.observe(view);
  fit();

  // ---------- Look direction (yaw around the local vertical, pitch above the horizon) ----------
  let yaw = 0, pitch = 0.08, fov = 60;
  const SUN_ANGLE = THREE.MathUtils.degToRad(75);    // local vertical vs. Sun direction: Sun 15° above horizon
  const ref = new THREE.Vector3(), perp = new THREE.Vector3(), up = new THREE.Vector3();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), dir = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0);

  // ---------- Interaction ----------
  win.addEventListener("pointerdown", () => { win.style.zIndex = ++skyCamZ; });
  $(".sc-close").onclick = () => close();

  function drag(el, onMove) {
    el.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.target.closest(".sc-close")) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      let x = e.clientX, y = e.clientY;
      const move = ev => { onMove(ev.clientX - x, ev.clientY - y); x = ev.clientX; y = ev.clientY; };
      const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
    });
  }
  drag(head, (dx, dy) => {                            // move (the header always stays reachable)
    const r = win.getBoundingClientRect();
    win.style.left = Math.min(innerWidth - 60, Math.max(60 - r.width, r.left + dx)) + "px";
    win.style.top = Math.min(innerHeight - 30, Math.max(0, r.top + dy)) + "px";
  });
  drag(view, (dx, dy) => {                            // look around, speed follows the zoom
    const k = THREE.MathUtils.degToRad(fov) / Math.max(1, view.clientHeight);
    yaw -= dx * k;
    pitch = Math.min(1.55, Math.max(-1.55, pitch + dy * k));
  });
  view.addEventListener("wheel", e => {
    e.preventDefault();
    fov = Math.min(100, Math.max(2, fov * Math.exp(e.deltaY * 0.001)));
  }, { passive: false });

  // ---------- Per-frame render ----------
  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const o = objects[name];
    if (!o) return;
    const P = o.mesh.position;
    const rTrue = BODIES[o.id] ? o.R / BODY_SCALE : 0;   // true radius, scene units

    // Local frame: vertical tilted 75° away from the Sun, forward = horizontal towards the Sun
    const sun = objects.Sun && objects.Sun !== o ? objects.Sun.mesh.position : null;
    if (sun) ref.copy(sun).sub(P); else ref.copy(X);
    if (ref.lengthSq() < 1e-40) ref.copy(X);
    ref.normalize();
    perp.crossVectors(ref, Z);
    if (perp.lengthSq() < 1e-8) perp.crossVectors(ref, X);
    perp.normalize();
    up.copy(ref).multiplyScalar(Math.cos(SUN_ANGLE)).addScaledVector(perp, Math.sin(SUN_ANGLE));
    fwd.copy(ref).addScaledVector(up, -ref.dot(up)).normalize();
    right.crossVectors(fwd, up);
    dir.copy(fwd).multiplyScalar(Math.cos(yaw)).addScaledVector(right, Math.sin(yaw))
       .multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch));

    cam.position.copy(P).addScaledVector(up, rTrue * 1.02);
    cam.up.copy(up);
    cam.lookAt(cam.position.clone().add(dir));
    cam.fov = fov;
    cam.updateProjectionMatrix();

    // Sizes for THIS camera, restored right after (the main view sets its own every frame)
    const saved = [];
    for (const q of Object.values(objects)) {
      saved.push([q, q.mesh.scale.x, q.mesh.visible]);
      const d = q.mesh.position.distanceTo(cam.position);
      if (q === o) {
        if (rTrue) q.mesh.scale.setScalar(rTrue);
        else q.mesh.visible = false;                    // the camera sits inside this object
      } else if (BODIES[q.id]) q.mesh.scale.setScalar(Math.max(q.R / BODY_SCALE, d * 0.0012));
      else q.mesh.scale.setScalar(d * 0.002 * (q.k || 1));
    }
    const skyPos = sky.position.clone();
    sky.position.copy(cam.position);
    renderer.render(scene, cam);
    sky.position.copy(skyPos);
    for (const [q, s, v] of saved) { q.mesh.scale.setScalar(s); q.mesh.visible = v; }

    const alt = rTrue ? `ALT ${Math.round(rTrue * 0.02 / SCALE / 1000).toLocaleString("en-US")} km · ` : "";
    const deg = r => Math.round(THREE.MathUtils.radToDeg(r));
    dataEl.textContent = `${alt}LOOK ${deg(pitch)}° · FOV ${deg(THREE.MathUtils.degToRad(fov))}°`;
  }
  frame();

  function close() {
    cancelAnimationFrame(raf);
    resizeObs.disconnect();
    delete skyCams[name];
    win.classList.add("closing");
    setTimeout(() => {
      win.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    }, 250);
  }

  return skyCams[name] = { close };
}

function injectSkyCamStyle() {
  if (document.getElementById("sky-cam-style")) return;
  const s = document.createElement("style");
  s.id = "sky-cam-style";
  s.textContent = `
    .sky-cam {
      position: fixed; width: 420px; height: 290px; min-width: 220px; min-height: 160px;
      max-width: 100vw; max-height: 100vh;
      display: flex; flex-direction: column; overflow: hidden; resize: both;
      background: #000c; color: #0f0; border: 1px solid #0f0;
      font: 11px monospace; text-shadow: 0 0 6px #0f0; box-shadow: 0 0 24px #0f03;
      user-select: none; animation: sc-open .3s cubic-bezier(.2,.9,.3,1) both;
    }
    .sky-cam.closing { animation: sc-close .25s ease-in forwards; }
    .sc-head, .sc-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px;
                         padding: 4px 8px; white-space: nowrap; overflow: hidden; flex: none; }
    .sc-head { border-bottom: 1px solid #0f03; cursor: move; touch-action: none; }
    .sc-foot { border-top: 1px solid #0f03; padding-right: 18px; }
    .sc-hint { color: #0f07; }
    .sc-close { background: none; border: 1px solid transparent; color: inherit; font: inherit;
                text-shadow: inherit; cursor: pointer; padding: 0 4px; }
    .sc-close:hover { border-color: #0f0; }
    .sc-view { position: relative; flex: 1; min-height: 0; background: #000; cursor: grab; touch-action: none; }
    .sc-view:active { cursor: grabbing; }
    .sc-view canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    @keyframes sc-open  { from { opacity: 0; transform: scale(.96); } }
    @keyframes sc-close { to { opacity: 0; transform: scale(.96); } }
  `;
  document.head.appendChild(s);
}
