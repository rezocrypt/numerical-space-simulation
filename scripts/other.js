

const dot = (u, v) => u[0]*v[0] + u[1]*v[1] + u[2]*v[2];

// eccentric anomaly from r, v relative to the focus, for gravitational parameter mu
function anomaly(r, v, mu) {
  const rn = Math.hypot(...r);
  const a = 1 / (2 / rn - dot(v, v) / mu);
  if (!(a > 0)) return null;
  return Math.atan2(dot(r, v) / Math.sqrt(mu * a), 1 - rn / a);
}

// infer the focus and mu from accelerations, then build [E, x, y, z] rows (focus-relative)
function prepare(h) {
  const S = [[0,0,0],[0,0,0],[0,0,0]], b = [0,0,0], used = [];
  for (let i = 1; i < h.length - 1; i++) {
    const a = h[i+1][1].map((c, k) => (c - h[i-1][1][k]) / (2 * dt));
    const an = Math.hypot(...a);
    if (!(an > 0)) continue;
    const u = a.map(c => c / an), p = h[i][0];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const m = (r === c ? 1 : 0) - u[r] * u[c];
      S[r][c] += m;
      b[r] += m * p[c];
    }
    used.push([i, an]);
  }
  const Si = inverse(S);
  const f = [0, 1, 2].map(r => dot(Si[r], b));            // focus

  let num = 0, den = 0;
  used.forEach(([i, an]) => {
    const r = h[i][0].map((c, k) => c - f[k]);
    const w = 1 / dot(r, r);
    num += an * w; den += w * w;
  });
  const mu = num / den;                                    // |a| = mu / r^2

  const rows = [];
  used.forEach(([i]) => {
    const r = h[i][0].map((c, k) => c - f[k]);
    const E = anomaly(r, h[i][1], mu);
    if (E !== null) rows.push([E, ...r]);
  });
  return { f, rows };
}



function simClock(start = new Date()) {
  const el = document.createElement("div");
  el.id = "sim-clock";                // styled and placed by the control dock (ui.js)
  document.body.appendChild(el);
  let t = 0; // elapsed sim seconds
  const p = n => String(n | 0).padStart(2, "0");

  const render = () => {
    const d = new Date(start.getTime() + t * 1000);
    const s = t % 86400;
    el.textContent = `${d.toISOString().slice(0, 19).replace("T", " ")} UTC\n` +
      `T+ ${Math.floor(t / 86400)}d ${p(s / 3600)}:${p(s % 3600 / 60)}:${p(s % 60)}`;
  };

  // The text is redrawn at most once per screen frame (tick() may run thousands of times per frame)
  let pending = false;
  const tick = dt => {
    t += dt;
    if (!pending) {
      pending = true;
      requestAnimationFrame(() => { pending = false; render(); });
    }
  };

  tick.reset = () => {
    t = 0;
    render();
  };

  tick.time = () => t;                       // elapsed sim seconds
  tick.set = v => { t = v; render(); };      // e.g. back to the solar-system time after a launch

  return tick;
}

const tick = simClock(new Date("2026-01-01T00:00:00Z"));