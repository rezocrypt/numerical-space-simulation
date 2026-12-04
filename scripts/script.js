// ---------- Config ----------
const G = 6.6743e-11;
let dt = 1500;                // main simulation step, s (set from the control dock via setSimDt)
const R = 6.771e6;            // launch distance from Earth's center, m
const MAX_HISTORY = 4000;

const bodies = Bodies.solarSystem();
let predictOn = true;

// ---------- Rocket ----------
class Rocket {
  constructor(bodies, name, x, v, m = 25000) {
    this.b = bodies;
    this.name = name;
    bodies.add(x, v, m, [0, 0, 0], name);   // registers itself in bodies
  }
  get i() { return this.b.indexOf(this.name); }
  get x() { return this.b.x[this.i]; }
  get v() { return this.b.v[this.i]; }

  setForce(f) { this.b.f[this.i] = f; }     // N, constant until changed
  stop() { this.setForce([0, 0, 0]); }

  thrustToward(target, F) {                 // F in N, aimed at a body by name
    const d = subtract_vectors(this.b.x[this.b.indexOf(target)], this.x);
    this.setForce(scalar_product(d, F / norm(d)));
  }
}

// ---------- Helpers ----------
// Rocket starts near `fromBody`, moving with it, plus `speed` toward `toBody`.
function launchRocket(name, fromBody, toBody, speed, offset) {
  const a = bodies.indexOf(fromBody);
  const b = bodies.indexOf(toBody);
  const d = subtract_vectors(bodies.x[b], bodies.x[a]);
  const dir = scalar_product(d, 1 / norm(d));
  return new Rocket(
    bodies, name,
    add_vectors(bodies.x[a], offset),
    add_vectors(bodies.v[a], scalar_product(dir, speed))
  );
}

// ---------- Rockets (add ALL bodies before creating the engine) ----------
const rocket = launchRocket("Nova Rocket", "Earth", "Sun", 0.004 * 12700, [0, R, 0]);

let v0 = null;

// Launch (shooting method) settings, read once when LAUNCH is pressed; editable in the control dock
let launchDt = 400;           // physics step of the launch simulation, s
let launchBatch = 300;        // physics steps per screen update during launch
let launchFrom = "Mars";      // launch planet (FROM picker in the control dock)
let launchTo = "Earth";       // target planet (TO picker in the control dock)
let launchEpsilon = 10000;    // precision: accepted miss distance at the target, m (read once when LAUNCH is pressed)
let activeShooter = null;     // ShootingMethod of the running launch (lets the dock change BATCH live)
let launchProgress = null;    // progress of the running search, shown in the dock (see onLaunchClick)
let launchFailedAt = -Infinity;   // performance.now() of the last failed launch (the dock shows a warning)

// Arrival replay (shown after the path is found; display only, same physics step as the launch)
let replayCruiseDt = 43200;   // simulated seconds shown per frame while cruising (12 h ≈ 10 s for 300 days)
let replayArrivalDt = 0.05;   // simulated seconds shown per frame at arrival (slow motion)

async function onLaunchClick() {
  if (simContext == "solar system") {
    v0 = null;
    simContext = "rocket shooting simulation"

    const sm = new ShootingMethod({
      bodies: engine.b,
      launch: launchFrom,
      target: launchTo,
      enableVisualization: true,
      arrivalT: 60 * 60 * 24 * 300,
      h: 10,
      dt: launchDt,
      epsilon: launchEpsilon,
      BATCH: launchBatch
    });

    activeShooter = sm;

    // Progress tracking (observation only, the search itself is unchanged): every test flight
    // that runs to the end is recorded, and the one with the smallest miss is kept for "use best".
    const progress = launchProgress =
      { flights: 0, last: null, best: Infinity, bestV: null, goal: sm.epsilon, skipped: false };
    const fDistance = sm.f_distance;
    sm.f_distance = async function (vInput, ...rest) {
      const v = [...vInput];
      const miss = await fDistance.call(this, vInput, ...rest);
      if (simContext === "rocket shooting simulation" && Array.isArray(miss) && miss.every(Number.isFinite)) {
        const d = norm(miss);
        progress.flights++;
        progress.last = d;
        if (d < progress.best) { progress.best = d; progress.bestV = v; }
      }
      return miss;
    };

    const clockT = tick.time();   // the solar system resumes from this moment afterwards
    try {
      try {
        v0 = await sm.shooting_method();
      } catch (e) {
        if (!progress.skipped) throw e;   // a stopped search may break off in the middle of an iteration
      }
      if (progress.skipped) v0 = progress.bestV;   // best completed flight (null = nothing finished yet)
      activeShooter = null;
      launchProgress = null;
      await playArrivalReplay(sm, v0);   // replay the found path from the launch moment (replay.js)
    } catch (e) {
      console.error("Launch failed:", e);
      launchFailedAt = performance.now();
      breakTrails();                     // no jump lines when the solar system resumes
    } finally {
      // Whatever happened, the solar system continues as before, with its own clock
      activeShooter = null;
      launchProgress = null;
      tick.set(clockT);
      simContext = "solar system";
    }
  }
}

// Stop the running search and fly the best trajectory found so far (LAUNCH button while computing)
function skipLaunch() {
  if (simContext !== "rocket shooting simulation" || !launchProgress) return;
  launchProgress.skipped = true;
  simContext = "rocket shooting stopped";   // the search returns at its next simContext check
}

// shooting_method("Moon", 60 * 60 * 24 * 2)

let simContext = 'solar system';

// ---------- Engine and history ----------
const engine = new GravityEngine(bodies, G, dt, 0);
const history = bodies.m.map(() => []);   // samples [position, velocity]

let BATCH = 1; // physics steps per render

// Changing dt: everything that uses it (engine, clock, orbit fitting) must stay in sync
function setSimDt(v) {
  dt = v;
  engine.dt = v;
  history.forEach(h => { h.length = 0; });   // old samples were spaced by the old dt
}

setInterval(() => {
  if (simContext == 'solar system') {
    let xdt, vdt;

    for (let s = 0; s < BATCH; s++) {
      ({ xdt, vdt } = engine.step());
      tick(dt);
      rocket.thrustToward("Sun", 1e3);

      xdt.forEach((p, j) => {
        (history[j] ??= []).push([p, vdt[j]]);
        if (history[j].length > MAX_HISTORY) history[j].shift();
      });
    }

    // render only once per batch
    xdt.forEach((p, j) => setPosition(bodies.names[j], p, undefined, bodies.names[j]));
  }
}, 0);

// ---------- Orbit drawing ----------
const skip = new Set(["Sun", "Moon"]);   // no orbit for these

setInterval(() => {
  if (simContext == 'solar system' &&  predictOn) {

    history.forEach((h, j) => {
      if (!h || skip.has(bodies.names[j]) || h.length < 10) return;

      const { f, rows } = prepare(h);
      if (rows.length < 10) return;

      const orbit = new EllipticOrbit(rows);
      orbit.solve();
      drawOrbit(
        bodies.names[j],
        Array.from({ length: 120 }, (_, i) =>
          orbit.predict(2 * Math.PI * i / 120).map((c, k) => c + f[k]))
      );
    });
  }
}, 500);

// All controls (panel, object list, orbit prediction, launch button) live in ui.js
