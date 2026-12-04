class GravityEngine {

    constructor(bodies, G, dt, PlummerConstant) {
        this.b = bodies;
        this.G = G ? G : 1;
        this.dt = dt ? dt : 0.01;
        this.epsilon = PlummerConstant ? PlummerConstant : 0.1;
    }


    // Getters for variables to get directly from bodies object
    get x() { return this.b.x; }  set x(val) { this.b.x = val; }
    get v() { return this.b.v; }  set v(val) { this.b.v = val; }
    get m() { return this.b.m; }
    get f() { return this.b.f; }
    get n() { return this.b.x.length; }     // follows add/remove automatically
    get dim() { return this.b.x[0].length; }





    // Returnes calculated accelrations
    get_a(x, m, f) {
        // Defining array of new accelrations of objects
        const a = []
        for (let i = 0; i < this.n; i++) {

            // Defining clear acceleration vector
            let a_i = new Array(this.dim).fill(0);

            // Iterating through each item
            for (let j = 0; j < this.n; j++) {
                // Do not calculating for itself
                if (j == i) { continue }

                // Using Newton's formula to get object's accelration due to force of gravity
                // a_i = add_vectors(a_i, scalar_product( subtract_vectors(x[j],x[i]), (G * m[j] / (norm(subtract_vectors(x[j],x[i]))**3))))
                a_i = add_vectors(a_i, scalar_product(subtract_vectors(x[j], x[i]), (this.G * m[j] / ((norm(subtract_vectors(x[j], x[i])) ** 2 + this.epsilon ** 2) ** (3 / 2)))))
            }
            let a_f = scalar_product(f[i], 1/m[i])      


            a[i] = add_vectors(a_i,a_f)
        }


        // Returning accelerations of all objects in a single vector
        return a
    }

    // Getting positions after dt time
    get_xdt(x, v, a) {

        // Here are stored all new positions of objects
        const xdt = []

        // Iterating through each object and calculating its position change
        for (let i = 0; i < this.n; i++) {
            const xidt = add_vectors(add_vectors(x[i], scalar_product(v[i], this.dt)), scalar_product(a[i], (0.5 * (this.dt ** 2))))
            xdt[i] = xidt
        }

        // Returning as array of xdt
        return xdt
    }

    
    // Getting velocities after dt time
    get_vdt(v, a, adt) {
        let vdt = []

        for (let i = 0; i < this.n; i++) {
            let vidt = add_vectors(v[i], scalar_product(add_vectors(a[i], adt[i]), (0.5 * this.dt)))
            vdt[i] = vidt
        }

        return vdt
    }

    // Function responsible for doing a single step
    step() {
        // Calculating corresponding vectors for each body
        const a = this.get_a(this.x, this.m, this.f)
        const xdt = this.get_xdt(this.x, this.v, a)
        const adt = this.get_a(xdt, this.m, this.f)
        const vdt = this.get_vdt(this.v, a, adt) // Varletts Method


        this.x = xdt
        this.v = vdt

        return { xdt, vdt }
    }
}


