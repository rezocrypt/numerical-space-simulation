// Function that automatically checks if two variables are vectors and have same dimension or not
function checkArrays(u1, u2) {
  if (!Array.isArray(u1) || !Array.isArray(u2) || u1.length !== u2.length) {
    throw new Error("u1 and u2 must be arrays of the same length");
  }
}

// Function for checking if given variable is array or not
function checkArray(x) {
  if (!Array.isArray(x)) {
    throw new Error(`x must be an array, received ${x} `);
  }
}

// Implementing dot product
function dot_product(u1,u2) {
    checkArrays(u1,u2)
    let sum = 0;
    for (let i = 0; i < u1.length; i++) {
        sum += (u1[i] * u2[i])
    }
    return sum
}

// Implementing scalar vector product
function scalar_product(u,c) {
    checkArray(u)
    if (typeof(c) !== "number"){ throw new Error("c is not a constant")}
    let v = []
    for (let i = 0; i < u.length; i++) {
        v[i] = u[i] * c
    }
    return v
}

// Implementing norm of vector
function norm(u) {
    checkArray(u)
    let squared_sum = 0;
    for (let i = 0; i < u.length; i++) {
        squared_sum += u[i]**2
    }
    norm_u = Math.sqrt(squared_sum)
    return norm_u
}

// Function for adding vectors (u1+u2)
function add_vectors(u1,u2){
    checkArrays(u1,u2)
    let v = []
    for (let i = 0; i < u1.length; i++) {
        v[i]=u1[i]+u2[i]
    }
    return v
}

// Function for subtracting vectors (u1-u2)
function subtract_vectors(u1,u2){
    checkArrays(u1,u2)
    let v = []
    for (let i = 0; i < u1.length; i++) {
        v[i]=u1[i]-u2[i]
    }
    return v
}


// Function for transposing matrix
function transpose(A) {
let T = []
for (let j = 0; j < A[0].length; j++) {
    T[j] = []
    for (let i = 0; i < A.length; i++) {
        T[j][i] = A[i][j]
    }
}
return T
}

// Function for matrix product (A*B), B can be matrix or vector
function matrix_product(A,B) {
let is_vector = !Array.isArray(B[0])
if (is_vector) {
    B = B.map(x => [x])
}
let C = []
for (let i = 0; i < A.length; i++) {
    C[i] = []
    for (let j = 0; j < B[0].length; j++) {
        let sum = 0
        for (let k = 0; k < B.length; k++) {
            sum += A[i][k] * B[k][j]
        }
        C[i][j] = sum
    }
}
if (is_vector) {
    C = C.map(row => row[0])
}
return C
}

// Function for inverse of matrix (Gauss-Jordan)
function inverse(A) {
let n = A.length
let M = []
for (let i = 0; i < n; i++) {
    M[i] = []
    for (let j = 0; j < n; j++) {
        M[i][j] = A[i][j]
        M[i][n+j] = (i === j) ? 1 : 0
    }
}
for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i+1; r < n; r++) {
        if (Math.abs(M[r][i]) > Math.abs(M[p][i])) { p = r }
    }
    let temp = M[i]
    M[i] = M[p]
    M[p] = temp
    let d = M[i][i]
    for (let j = 0; j < 2*n; j++) {
        M[i][j] = M[i][j] / d
    }
    for (let r = 0; r < n; r++) {
        if (r !== i) {
            let f = M[r][i]
            for (let j = 0; j < 2*n; j++) {
                M[r][j] = M[r][j] - f * M[i][j]
            }
        }
    }
}
let inv = []
for (let i = 0; i < n; i++) {
    inv[i] = []
    for (let j = 0; j < n; j++) {
        inv[i][j] = M[i][n+j]
    }
}
return inv
}