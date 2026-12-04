// ================= Arrival replay =================
// Runs after the shooting method has found v0 (the search itself is unchanged):
//
//   1. PREPARE   the found flight is computed once more with exactly the same setup as
//                ShootingMethod.f_distance: same cloned bodies, same Rocket, same GravityEngine,
//                same step (sm.dt) and the same number of steps. Positions are stored.
//   2. CRUISE    the flight is played back from the launch moment at replayCruiseDt
//                simulated seconds per frame.
//   3. ARRIVAL   playback slows smoothly down to replayArrivalDt per frame. An "arrival cam"
//                card opens: a camera standing on the target planet scans the sky, locks
//                onto the satellite and tracks it until contact.
//
// The replay changes only how the result is SHOWN (how much simulated time passes per frame),
// never the physics step, so the satellite flies exactly the path the solver found.
// After the replay the simulation continues exactly as before (from the launch moment).

const replay = { label: "", skip: () => {} };

async function playArrivalReplay(sm, v0) {
  if (!Array.isArray(v0) || !v0.every(Number.isFinite)) return;
  simContext = "arrival replay";
  let skipped = false;
  replay.skip = () => { skipped = true; };

  replay.label = "⏳ PREPARING REPLAY…";
  const flight = await computeFlight(sm, v0, () => skipped);
  replay.label = "";
  if (flight && !skipped) await playFlight(sm, flight, () => skipped);

  replay.skip = () => {};
  breakTrails();                                   // no jump lines when the solar system resumes
}

// ---------- 1. PREPARE: recompute the found flight (same setup as f_distance) ----------
async function computeFlight(sm, v0, isSkipped) {
  const bodies = Object.assign(Object.create(Object.getPrototypeOf(sm.bodies)), structuredClone(sm.bodies));
  const iL = bodies.indexOf(sm.launch);
  new Rocket(bodies, sm.satelliteName, add_vectors(bodies.x[iL], sm.launchOffset), add_vectors(bodies.v[iL], v0));
  const engine = new GravityEngine(bodies, sm.G, sm.dt, 0);

  const dt = sm.dt;
  const n = bodies.x.length, names = bodies.names.slice();
  const iSat = bodies.indexOf(sm.satelliteName), iTgt = bodies.indexOf(sm.target);
  const total = Math.ceil(sm.T / (dt * sm.BATCH)) * sm.BATCH;     // same step count as f_distance

  const rSurface = (BODIES[sm.target]?.r ?? 0) * 1000;            // real radius, m (0 = no surface)
  const lockDist = Math.max(rSurface * 40, 1e8);                  // the camera locks on inside this range
  const nearDist = lockDist * 3;                                  // store every step inside this range

  // Storage: every `stride`-th step, plus every step near the target
  const stride = Math.max(1, Math.ceil(total / 80000));
  const maxK = Math.ceil(total / stride) + 2 + Math.min(total, 200000);
  const times = new Float64Array(maxK), pos = new Float64Array(maxK * n * 3);
  let K = 0;
  const store = (t, x) => {
    if (K >= maxK) return;
    times[K] = t;
    for (let i = 0, o = K * n * 3; i < n; i++, o += 3) { pos[o] = x[i][0]; pos[o + 1] = x[i][1]; pos[o + 2] = x[i][2]; }
    K++;
  };
  const dist = x => Math.hypot(x[iSat][0] - x[iTgt][0], x[iSat][1] - x[iTgt][1], x[iSat][2] - x[iTgt][2]);

  store(0, bodies.x);
  let prevD = dist(bodies.x), tEnd = total * dt, impact = false;
  let closest = prevD, closestT = 0, lockT = null;

  for (let k = 1; k <= total; k++) {
    const { xdt } = engine.step();
    const d = dist(xdt);
    if (d < closest) { closest = d; closestT = k * dt; }
    if (lockT === null && d < lockDist) lockT = k * dt;
    const hit = d < rSurface;
    if (k % stride === 0 || k === total || d < nearDist || hit) store(k * dt, xdt);
    if (hit) {                                                    // exact surface crossing time
      tEnd = (k - 1) * dt + dt * (prevD - rSurface) / (prevD - d);
      impact = true;
      break;
    }
    prevD = d;
    if (k % 1500 === 0) {
      replay.label = `⏳ PREPARING REPLAY ${Math.floor(100 * k / total)}%`;
      await new Promise(r => setTimeout(r));
      if (isSkipped()) return null;
    }
  }
  if (!impact) tEnd = Math.min(tEnd, times[K - 1]);
  if (lockT === null) lockT = closestT;
  return { n, names, iSat, iTgt, times, pos, K, tEnd, impact, closest, lockT, rSurface, lockDist };
}

// ---------- Reading the stored flight (linear interpolation between stored steps) ----------
function flightSegment(f, t) {
  let lo = 0, hi = f.K - 1;
  if (t >= f.times[hi]) return [hi - 1, 1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f.times[m] <= t) lo = m; else hi = m; }
  return [lo, (t - f.times[lo]) / (f.times[lo + 1] - f.times[lo])];
}
const flightCoord = (f, k, i, c) => f.pos[(k * f.n + i) * 3 + c];

function flightPositions(f, t, out) {
  const [p, a] = flightSegment(f, t);
  for (let i = 0; i < f.n; i++)
    for (let c = 0; c < 3; c++)
      out[i][c] = flightCoord(f, p, i, c) * (1 - a) + flightCoord(f, p + 1, i, c) * a;
  return out;
}

// Satellite relative to target: position (m) and velocity (m/s)
function flightRelative(f, t) {
  const [p, a] = flightSegment(f, t);
  const rel = k => [0, 1, 2].map(c => flightCoord(f, k, f.iSat, c) - flightCoord(f, k, f.iTgt, c));
  const r0 = rel(p), r1 = rel(p + 1), span = f.times[p + 1] - f.times[p];
  return { r: r0.map((c, k) => c * (1 - a) + r1[k] * a), v: r0.map((c, k) => (r1[k] - c) / span) };
}

// ---------- 2-3. PLAYBACK ----------
function playFlight(sm, f, isSkipped) {
  return new Promise(resolve => {
    const satName = f.names[f.iSat];
    const out = Array.from({ length: f.n }, () => [0, 0, 0]);
    const TAU = 90;                                  // slow-down time constant, frames
    const openT = Math.max(0, f.tEnd - (f.tEnd - f.lockT) * 30);   // card opens a few seconds before lock
    let t = 0, last = performance.now(), card = null, endAt = null, perFrame = replayCruiseDt;

    // Back to the launch moment
    tick.reset();
    breakTrails();
    clearTrails(satName);
    const show = () => flightPositions(f, t, out).forEach((p, j) => setPosition(f.names[j], p, undefined, f.names[j]));
    show();
    const step = Math.max(1, Math.floor(f.K / 800)), path = [];
    for (let k = 0; k < f.K; k += step) path.push([0, 1, 2].map(c => flightCoord(f, k, f.iSat, c)));
    path.push(flightPositions(f, f.tEnd, out)[f.iSat].slice());
    drawOrbit(satName, path, 0x7fffe8, false);       // found path, dashed

    function frame(now) {
      const real = Math.min((now - last) / 1000, 0.1);
      last = now;

      if (isSkipped() && t < f.tEnd) {               // skip: jump straight to arrival
        tick(f.tEnd - t);
        t = f.tEnd;
        show();
      } else if (t < f.tEnd) {
        const rem = f.tEnd - t;
        perFrame = Math.min(replayCruiseDt, Math.max(replayArrivalDt, rem / TAU));
        const adv = Math.min(perFrame * real * 60, rem);
        t += adv;
        tick(adv);
        show();
      }

      if (!card && t >= openT && !isSkipped()) card = openArrivalCam(f, sm.target, satName);
      if (card) card.update(t, perFrame, real);

      if (t >= f.tEnd && endAt === null) { endAt = now; card?.arrive(); }
      if (endAt !== null && now - endAt > (isSkipped() ? 0 : 5000)) {
        card?.close();
        resolve();
        return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

// ================= Arrival cam card =================
function openArrivalCam(f, targetName, satName) {
  injectArrivalCamStyle();
  const W = 400, H = 225;

  // ---------- DOM ----------
  const card = document.createElement("div");
  card.id = "arrival-cam";
  card.innerHTML = `
    <div class="ac-head">
      <span><span class="ac-rec">●</span> REC · ARRIVAL CAM · ${targetName.toUpperCase()} SURFACE</span>
      <span class="ac-clock"></span>
    </div>
    <div class="ac-view">
      <canvas class="ac-hud"></canvas>
      <div class="ac-scan"></div>
      <div class="ac-flash"></div>
    </div>
    <div class="ac-foot"><span class="ac-status">SCANNING SKY…</span><span class="ac-data"></span></div>`;
  document.body.appendChild(card);
  const $ = s => card.querySelector(s);
  const view = $(".ac-view"), hud = $(".ac-hud"), flash = $(".ac-flash");
  const statusEl = $(".ac-status"), dataEl = $(".ac-data"), clockEl = $(".ac-clock");

  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  const dpr = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H);
  view.prepend(renderer.domElement);
  hud.width = W * dpr; hud.height = H * dpr;
  const g = hud.getContext("2d");
  g.scale(dpr, dpr);

  // ---------- Camera placement: on the target, just above the surface near the arrival point ----------
  const end = flightRelative(f, f.tEnd);
  const dirEnd = new THREE.Vector3(...end.r).normalize();
  const inc = new THREE.Vector3(...end.v).normalize();          // direction the satellite travels
  let side = new THREE.Vector3().crossVectors(dirEnd, inc);
  if (side.lengthSq() < 1e-8) side = new THREE.Vector3(1, 0, 0).cross(dirEnd);
  side.normalize();
  const up = dirEnd.clone().addScaledVector(side, 0.07).normalize();   // ~4° beside the arrival point
  const rCam = f.rSurface ? f.rSurface * 1.02 : 5e6;                   // m, "in the atmosphere"
  const camOffset = up.clone().multiplyScalar(rCam * SCALE);
  const rSurfaceScene = f.rSurface * SCALE;

  const cam = new THREE.PerspectiveCamera(50, W / H, 1e-10, 5000);
  cam.up.copy(up);
  let firstFrame = true, locked = false, lockAt = 0, arrivedAt = 0, fov = 12;
  const lookQ = new THREE.Quaternion(), m4 = new THREE.Matrix4();
  const toSat = new THREE.Vector3(), lookPt = new THREE.Vector3();
  const shakeQ = new THREE.Quaternion(), shakeE = new THREE.Euler();

  // Impact fireball (lives in the scene, sized for the arrival cam)
  let fireball = null;

  // ---------- Rendering the card (sizes adapted to THIS camera, then restored) ----------
  const nearR = Math.max(f.rSurface * 0.05, 1e5) * SCALE, farR = f.lockDist * 3 * SCALE;
  const logT = d => Math.min(1, Math.max(0, Math.log(d / nearR) / Math.log(farR / nearR)));   // 0 near .. 1 far

  function renderView(tgtObj, satObj) {
    const saved = [];
    for (const o of Object.values(objects)) {
      saved.push([o, o.mesh.scale.x, o.mesh.visible]);
      const d = o.mesh.position.distanceTo(cam.position);
      let r;
      if (o === tgtObj && rSurfaceScene) r = rSurfaceScene;                 // target at TRUE size
      else if (o === satObj) r = d * (0.05 - 0.046 * logT(d));              // dot far away, model up close
      else if (BODIES[o.id]) r = Math.max(o.R / BODY_SCALE, d * 0.0012);    // true sizes in the sky
      else r = d * 0.002 * (o.k || 1);
      o.mesh.scale.setScalar(r);
      if (o === satObj && arrivedAt && f.impact) o.mesh.visible = false;
    }
    const skyPos = sky.position.clone();
    sky.position.copy(cam.position);
    renderer.render(scene, cam);
    sky.position.copy(skyPos);
    for (const [o, s, v] of saved) { o.mesh.scale.setScalar(s); o.mesh.visible = v; }
  }

  // ---------- HUD ----------
  const fmtKm = m => Math.round(m / 1000).toLocaleString("en-US").replace(/,/g, " ") + " km";
  const fmtT = s => {
    s = Math.max(0, s);
    const h = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = (s % 60).toFixed(1).padStart(4, "0");
    return h > 48 ? `${(s / 86400).toFixed(1)} d` : `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${ss}`;
  };

  function drawHud(satPos, d, now) {
    g.clearRect(0, 0, W, H);
    g.strokeStyle = g.fillStyle = "#0f0";
    g.shadowColor = "#0f0"; g.shadowBlur = 4;
    g.font = "10px monospace";
    g.lineWidth = 1;

    // frame corners and faint center cross
    g.globalAlpha = .55;
    for (const [x, y, sx, sy] of [[8, 8, 1, 1], [W - 8, 8, -1, 1], [8, H - 8, 1, -1], [W - 8, H - 8, -1, -1]]) {
      g.beginPath(); g.moveTo(x, y + 14 * sy); g.lineTo(x, y); g.lineTo(x + 14 * sx, y); g.stroke();
    }
    g.globalAlpha = .25;
    g.beginPath(); g.moveTo(W / 2 - 10, H / 2); g.lineTo(W / 2 + 10, H / 2);
    g.moveTo(W / 2, H / 2 - 10); g.lineTo(W / 2, H / 2 + 10); g.stroke();
    g.globalAlpha = 1;

    const p = satPos.clone().project(cam);
    const onScreen = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
    const sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * H;

    if (!locked) {                                       // searching: rotating dashed box at center
      g.save();
      g.translate(W / 2, H / 2); g.rotate(now / 900);
      g.setLineDash([4, 4]); g.globalAlpha = .7;
      g.strokeRect(-22, -22, 44, 44);
      g.restore();
      g.fillText("ACQUIRING", W / 2 - 24, H / 2 + 36);
      if (onScreen) { g.globalAlpha = .6; g.strokeRect(sx - 3, sy - 3, 6, 6); g.globalAlpha = 1; }
    } else if (onScreen && !(arrivedAt && f.impact)) {   // locked: brackets on the satellite
      const snap = Math.min(1, (now - lockAt) / 350);
      const s = 12 + 26 * (1 - snap) + 2 * Math.sin(now / 120);
      g.lineWidth = 1.5;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.beginPath();
        g.moveTo(sx + dx * s, sy + dy * (s - 6)); g.lineTo(sx + dx * s, sy + dy * s); g.lineTo(sx + dx * (s - 6), sy + dy * s);
        g.stroke();
      }
      g.fillText(satName.toUpperCase(), sx + s + 4, sy - 4);
      g.fillText(fmtKm(d), sx + s + 4, sy + 8);
    }
  }

  // ---------- Per-frame update ----------
  function update(t, perFrame, real) {
    const tgtObj = objects[targetName], satObj = objects[satName];
    if (!tgtObj || !satObj) return;
    const now = performance.now();
    const { r, v } = flightRelative(f, t);
    const d = Math.hypot(...r);

    cam.position.copy(tgtObj.mesh.position).add(camOffset);

    if (!locked && d < f.lockDist) {
      locked = true; lockAt = now;
      statusEl.textContent = "◆ TARGET LOCKED — TRACKING";
      card.classList.add("ac-locked");
    }

    // Look at the satellite; while scanning, sway around it as if searching
    toSat.copy(satObj.mesh.position).sub(cam.position).normalize();
    const amp = locked ? Math.max(0, 1 - (now - lockAt) / 900) : 1;
    toSat.applyAxisAngle(up, Math.sin(now / 1100) * 0.12 * amp)
         .applyAxisAngle(side, Math.cos(now / 1700) * 0.07 * amp);
    const upSafe = Math.abs(toSat.dot(up)) > 0.995 ? side : up;
    lookPt.copy(cam.position).add(toSat);
    m4.lookAt(cam.position, lookPt, upSafe);
    lookQ.setFromRotationMatrix(m4);
    if (firstFrame) { cam.quaternion.copy(lookQ); firstFrame = false; }
    else cam.quaternion.slerp(lookQ, 1 - Math.exp(-real * (locked ? 9 : 2.5)));

    // shake right after contact
    if (arrivedAt && f.impact) {
      const k = Math.max(0, 1 - (now - arrivedAt) / 900) * 0.01;
      cam.quaternion.multiply(shakeQ.setFromEuler(shakeE.set((Math.random() - .5) * k, (Math.random() - .5) * k, 0)));
    }

    // Zoom: telephoto far away, wide when close
    const wantFov = 55 - 45 * logT(d * SCALE);
    fov += (wantFov - fov) * (1 - Math.exp(-real * 4));
    cam.fov = fov;
    cam.updateProjectionMatrix();

    // Fireball after contact
    if (fireball) {
      const age = (now - arrivedAt) / 1000;
      const s = rSurfaceScene * 0.35 * Math.min(1, age / .5) ** .5;
      fireball.scale.set(s, s, 1);
      fireball.material.opacity = Math.max(0, 1 - age / 4);
    }

    renderView(tgtObj, satObj);
    drawHud(satObj.mesh.position, d, now);

    const tLeft = f.tEnd - t;
    clockEl.textContent = arrivedAt ? "T− 00:00:00.0" : "T− " + fmtT(tLeft);
    if (!arrivedAt)
      dataEl.textContent = `RNG ${fmtKm(d)} · ${(Math.hypot(...v) / 1000).toFixed(2)} km/s · dt ${+perFrame.toPrecision(3)} s/f`;
  }

  function arrive() {
    arrivedAt = performance.now();
    if (f.impact) {
      statusEl.textContent = "✸ CONTACT — IMPACT CONFIRMED";
      flash.classList.add("on");
      const satObj = objects[satName];
      if (satObj && rSurfaceScene) {
        fireball = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
        }));
        fireball.position.copy(satObj.mesh.position);
        fireball.scale.set(0, 0, 1);
        scene.add(fireball);
      }
    } else {
      statusEl.textContent = `◇ CLOSEST APPROACH ${fmtKm(f.closest)}`;
    }
    card.classList.add("ac-arrived");
  }

  function close() {
    card.classList.add("closing");
    if (fireball) { scene.remove(fireball); fireball.material.map.dispose(); fireball.material.dispose(); }
    setTimeout(() => {
      card.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    }, 600);
  }

  return { update, arrive, close };
}

function injectArrivalCamStyle() {
  if (document.getElementById("arrival-cam-style")) return;
  const s = document.createElement("style");
  s.id = "arrival-cam-style";
  s.textContent = `
    #arrival-cam {
      position: fixed; top: 10px; left: 10px; z-index: 10000; width: 400px;
      background: #000c; color: #0f0; border: 1px solid #0f0;
      font: 11px monospace; text-shadow: 0 0 6px #0f0;
      box-shadow: 0 0 24px #0f03; user-select: none; pointer-events: none;
      transform-origin: center; animation: ac-open .45s cubic-bezier(.2,.9,.3,1) both;
    }
    #arrival-cam.closing { animation: ac-close .6s ease-in forwards; }
    .ac-head, .ac-foot { display: flex; justify-content: space-between; gap: 8px; padding: 5px 8px; white-space: nowrap; }
    .ac-head { border-bottom: 1px solid #0f03; }
    .ac-foot { border-top: 1px solid #0f03; }
    .ac-rec { color: #f33; text-shadow: 0 0 6px #f33; animation: ac-blink 1s steps(2) infinite; }
    .ac-view { position: relative; width: 400px; height: 225px; overflow: hidden; background: #000; }
    .ac-view canvas { position: absolute; inset: 0; width: 400px; height: 225px; display: block; }
    .ac-scan { position: absolute; inset: 0;
      background: repeating-linear-gradient(0deg, #0003 0 1px, transparent 1px 3px),
                  radial-gradient(ellipse at center, transparent 55%, #000a 100%); }
    .ac-flash { position: absolute; inset: 0; background: #fff6e0; opacity: 0; }
    .ac-flash.on { animation: ac-flash 1.6s ease-out forwards; }
    #arrival-cam.ac-locked .ac-status { animation: ac-blink .25s steps(2) 6; }
    #arrival-cam.ac-arrived .ac-status { color: #fff; text-shadow: 0 0 8px #ffb347; }
    @keyframes ac-open  { from { opacity: 0; transform: scaleY(.02) scaleX(.6); } 60% { opacity: 1; transform: scaleY(.02); } to { transform: none; } }
    @keyframes ac-close { to { opacity: 0; transform: scaleY(.02); } }
    @keyframes ac-blink { 50% { opacity: .2; } }
    @keyframes ac-flash { 0% { opacity: .95; } 100% { opacity: 0; } }
  `;
  document.head.appendChild(s);
}
