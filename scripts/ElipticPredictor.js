    // Class for calculating the eliptic orbit of a body in 3D space using least squares method
    class EllipticOrbit {


        constructor(points) {
            this.points = points;


            // Defining variables required for least squares solution
            const X = []
            const y1 = []
            const y2 = []
            const y3 = []

            // Filling the variables with the data points (y)
            for (let i = 0; i < points.length; i++) {
                y1[i] = points[i][1]
                y2[i] = points[i][2]
                y3[i] = points[i][3]
            }

            // Filling the design matrix with the data points (X)
            for (let i = 0; i < points.length; i++) {
                const t = points[i][0]
                X[i] = [1, Math.cos(t), Math.sin(t)]
            }

            // Storing the variables in the class
            this.X = X // Design Matrix
            this.y1 = y1
            this.y2 = y2
            this.y3 = y3
        }

        // Function that calculates and returns least squares solution
        leastSquaresSolver(X, y) {
            const betta = matrix_product(matrix_product(inverse(matrix_product(transpose(X), X)), transpose(X)), y)
            return betta
        }

        // Function for solving and getting coefficients
        solve() {
            // Getting the coefficients for each of the three dimensions
            const c1a1b1 = this.leastSquaresSolver(this.X, this.y1)
            const c2a2b2 = this.leastSquaresSolver(this.X, this.y2)
            const c3a3b3 = this.leastSquaresSolver(this.X, this.y3)

            // Storing the coefficients in a solution array
            const solution = [
                c1a1b1,
                c2a2b2,
                c3a3b3
            ]

            // Storing the solution in the class
            this.solution = solution;

            // Returning the solution
            return solution
        }

        // Function for returning the predicted value for time t
        predict(t) {
            // Checking if the solution has been calculated
            if (!this.solution) {
                throw new Error("Solution not calculated. Call the solve() method first.");
            }

            // Array to hold the predicted position coordinates
            const position = []


            // Calculating the predicted position for each dimension using the coefficients by just calling f(t)
            for (let i = 0; i < 3; i++) {
                const c = this.solution[i][0]
                const a = this.solution[i][1]
                const b = this.solution[i][2]
                position[i] = c + a * Math.cos(t) + b * Math.sin(t)
            }

            // Returning the predicted position
            return position

        }
    }