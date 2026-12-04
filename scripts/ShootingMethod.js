function lambert(bodies, launchName, targetName, T, G, launchOffset, sunName = "Sun", prograde = true) {
    // ---------- Vector helpers ----------
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const len = a => Math.sqrt(dot(a, a));

    const iSun = bodies.indexOf(sunName);
    const iL = bodies.indexOf(launchName);
    const mu = G * bodies.m[iSun];


    // ---------- Target position at arrival (run engine once, no rocket) ----------
    const clone = Object.assign(Object.create(Object.getPrototypeOf(bodies)), structuredClone(bodies));
    const dtP = 600;                                   // coarse step is enough for a guess
    const eng = new GravityEngine(clone, G, dtP, 0);
    let step;
    for (let t = 0; t < T; t += dtP) step = eng.step();
    const iT = clone.indexOf(targetName);
    const iS = clone.indexOf(sunName);

    // ---------- r1, r2 relative to the Sun ----------
    const r1 = sub(add(bodies.x[iL], launchOffset), bodies.x[iSun]);
    const r2 = sub(step.xdt[iT], step.xdt[iS]);

    // ---------- Step 1: geometry ----------
    const R1 = len(r1), R2 = len(r2);
    const cosDth = Math.min(1, Math.max(-1, dot(r1, r2) / (R1 * R2)));
    let dth = Math.acos(cosDth);
    const cz = r1[0] * r2[1] - r1[1] * r2[0];
    if (prograde ? cz < 0 : cz >= 0) dth = 2 * Math.PI - dth;

    const A = Math.sin(dth) * Math.sqrt(R1 * R2 / (1 - Math.cos(dth)));
    if (Math.abs(A) < 1e-12) throw new Error("Lambert: dθ ≈ 0 or 180°, plane undefined");

    // ---------- Step 2: Stumpff functions ----------
    function C(z) {
        if (z > 1e-8) return (1 - Math.cos(Math.sqrt(z))) / z;
        if (z < -1e-8) return (Math.cosh(Math.sqrt(-z)) - 1) / (-z);
        return 1 / 2;
    }
    function S(z) {
        if (z > 1e-8) { const s = Math.sqrt(z); return (s - Math.sin(s)) / (s * s * s); }
        if (z < -1e-8) { const s = Math.sqrt(-z); return (Math.sinh(s) - s) / (s * s * s); }
        return 1 / 6;
    }

    // ---------- Step 3: y(z), F(z) ----------
    const y = z => R1 + R2 + A * (z * S(z) - 1) / Math.sqrt(C(z));
    function F(z) {
        const yz = y(z);
        if (yz < 0) return -Infinity;
        return Math.pow(yz / C(z), 1.5) * S(z) + A * Math.sqrt(yz) - Math.sqrt(mu) * T;
    }

    // ---------- Step 4: bisection ----------
    let zHi = 4 * Math.PI * Math.PI - 1e-6;
    let zLo = -1;
    while (F(zLo) > 0) zLo *= 2;
    for (let i = 0; i < 200; i++) {
        const zM = 0.5 * (zLo + zHi);
        if (F(zM) > 0) zHi = zM; else zLo = zM;
    }
    const z = 0.5 * (zLo + zHi);

    // ---------- Step 5: departure velocity ----------
    const yz = y(z);
    const f = 1 - yz / R1;
    const g = A * Math.sqrt(yz / mu);
    const v1 = [0, 1, 2].map(k => (r2[k] - f * r1[k]) / g);        // Sun-relative

    // ---------- Step 6: convert to vInput (relative to launch body) ----------
    const vLaunchRel = sub(bodies.v[iL], bodies.v[iSun]);
    return sub(v1, vLaunchRel);                                     // = v0
}


class ShootingMethod {
    constructor(params) {
        // The bodies object
        this.bodies = params.bodies;

        // Constants
        this.G = params.G ? params.G : 6.6743e-11;                 // Gravitation constant
        this.dt = params.dt ? params.dt : 10;                      // Physics time step, s
        this.launch = params.launch ? params.launch : "Earth";     // Launch body name
        this.target = params.target ? params.target : "Mars";      // Target body name

        // Flight time, s: given, or Hohmann time by default
        if (params.arrivalT) {
            this.T = params.arrivalT;
        } else {
            const b = this.bodies, iSun = b.indexOf("Sun");
            const dist = name => norm(add_vectors(b.x[b.indexOf(name)], scalar_product(b.x[iSun], -1)));
            const a = (dist(this.launch) + dist(this.target)) / 2;
            this.T = Math.PI * Math.sqrt(a ** 3 / (this.G * b.m[iSun]));
        }

        // Simulation settings
        this.BATCH = params.BATCH ? params.BATCH : 300;            // Physics steps per screen update
        this.launchOffset = params.launchOffset ? params.launchOffset : [0, -0.7e9, 0]; // Start offset from launch body, m
        this.satelliteName = params.satelliteName ? params.satelliteName : "Satellite"; // Rocket name
        this.enableVisualization = params.enableVisualization !== undefined ? params.enableVisualization : true;

        // Shooting method settings
        this.h = params.h ? params.h : 10;                         // Finite-difference step for Jacobian, m/s
        this.epsilon = params.epsilon ? params.epsilon : 10000;    // Convergence tolerance on miss distance, m
    }

    // ---------- Custom test rocket (your logic goes here) ----------
    async f_distance(vInput, targetObject = this.target, T = this.T) {
        // ---------- Config ----------
        const G = this.G;
        const dt = this.dt;
        console.log(this.bodies);
        
        const bodies = Object.assign(Object.create(Object.getPrototypeOf(this.bodies)), structuredClone(this.bodies));
        let timePassed = 0;
        let closestDistanceVector;
        // const BATCH = this.BATCH;              // physics steps per screen update
        const launchName = this.launch;
        const launchOffset = this.launchOffset;
        const satelliteName = this.satelliteName;

        // ---------- Rocket (same velocity as Earth, created BEFORE the engine) ----------
        function createTestRocket() {
            const a = bodies.indexOf(launchName);
            const rLaunch = bodies.x[a];

            const x = add_vectors(rLaunch, launchOffset);   // start position, m
            const v = add_vectors(bodies.v[a], vInput);     // launch body velocity + input, m/s

            return new Rocket(bodies, satelliteName, x, v);
        }

        const testRocket = createTestRocket();
        tick.reset()
        breakTrails();

        // ---------- Engine ----------
        const engine = new GravityEngine(bodies, G, dt, 0);
        const rocketId = bodies.indexOf(satelliteName);

        let i = 0;

        // ---------- Main loop ----------
        while (timePassed < T) {
            let step;

            // Physics: many steps per screen update
            for (let k = 0; k < this.BATCH; k++) {
                if (simContext && simContext !== "rocket shooting simulation") { return closestDistanceVector }

                step = engine.step();

                // Getting rocket and target position
                const rNew = step.xdt[rocketId];
                const rTargetNew = step.xdt[bodies.indexOf(targetObject)];

                // Calculating distance from destination
                closestDistanceVector = add_vectors(rTargetNew, scalar_product(rNew, -1));

                timePassed += dt;
            }

            // ---------- Screen: once per batch ----------
            if (this.enableVisualization) {
                tick(dt * (this.BATCH));
                step.xdt.forEach((p, j) => {
                    setPosition(bodies.names[j], p, undefined, bodies.names[j]);
                });
                await new Promise(resolve => setTimeout(resolve, 1));
                i++;
            }

        }

        // ---------- Result ----------
        return closestDistanceVector
    }

    async shooting_method(targetObject = this.target, T = this.T) {
        // Defining standard basis vectors
        const ex = [1, 0, 0]
        const ey = [0, 1, 0]
        const ez = [0, 0, 1]

        // Finite-difference step
        const h = this.h

        // Initial guess: straight line from launch body to target in time T
        let d = add_vectors(this.bodies.x[this.bodies.indexOf(targetObject)], scalar_product(this.bodies.x[this.bodies.indexOf(this.launch)], -1))
        const dist0 = norm(d)
        let v0_dir = scalar_product(d, 1 / dist0)
        let v0_magnitude = dist0 / T
        let v0 = scalar_product(v0_dir, v0_magnitude)
        v0 = lambert(this.bodies, this.launch, targetObject, T, this.G, this.launchOffset);

        let v0_distance = Infinity
        let epsilon = this.epsilon;   // Convergence tolerance

        while (v0_distance > epsilon) {

            if (simContext && simContext !== "rocket shooting simulation") { return v0 }

            const v_plus_hex = add_vectors(v0, scalar_product(ex, h))
            const v_plus_hey = add_vectors(v0, scalar_product(ey, h))
            const v_plus_hez = add_vectors(v0, scalar_product(ez, h))

            // Miss-distance vector at current velocity
            const fv = (await this.f_distance(v0, targetObject, T))

            // Miss-distance vector when velocity is increased by h in each direction
            const fv_plus_hex = await this.f_distance(v_plus_hex, targetObject, T)
            const fv_plus_hey = await this.f_distance(v_plus_hey, targetObject, T)
            const fv_plus_hez = await this.f_distance(v_plus_hez, targetObject, T)

            const partial_f_x_v_x = (fv_plus_hex[0] - fv[0]) / h
            const partial_f_y_v_x = (fv_plus_hex[1] - fv[1]) / h
            const partial_f_z_v_x = (fv_plus_hex[2] - fv[2]) / h

            const partial_f_x_v_y = (fv_plus_hey[0] - fv[0]) / h
            const partial_f_y_v_y = (fv_plus_hey[1] - fv[1]) / h
            const partial_f_z_v_y = (fv_plus_hey[2] - fv[2]) / h

            const partial_f_x_v_z = (fv_plus_hez[0] - fv[0]) / h
            const partial_f_y_v_z = (fv_plus_hez[1] - fv[1]) / h
            const partial_f_z_v_z = (fv_plus_hez[2] - fv[2]) / h

            const Jacobian = [
                [partial_f_x_v_x, partial_f_x_v_y, partial_f_x_v_z],
                [partial_f_y_v_x, partial_f_y_v_y, partial_f_y_v_z],
                [partial_f_z_v_x, partial_f_z_v_y, partial_f_z_v_z],
            ]

            const JacobianInverse = math.inv(Jacobian)

            const v_new = add_vectors(v0, scalar_product(math.multiply(JacobianInverse, fv), -1))
            v0 = [...v_new]
            v0_distance = norm(fv);

            console.log(`Distance`, v0_distance, `Velocity`, v0);
        }


        return v0
    }
}