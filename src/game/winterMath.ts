// The event's verified simulation can run in a browser and in a Node worker
// with different JS engine versions. Keep its nontrivial math on identical
// operation sequences instead of relying on engine-specific libm functions.
// Ordinary gameplay and its replay continue to use their original Math.
const pi = Math.PI;
const tau = 2 * pi;

function sin(angle: number) {
  let x = angle - tau * Math.floor((angle + pi) / tau);
  if (x > pi / 2) x = pi - x;
  if (x < -pi / 2) x = -pi - x;
  const z = x * x;
  return x * (1 - z * (1/6 - z * (1/120 - z * (1/5040 - z * (1/362880 -
    z * (1/39916800 - z * (1/6227020800 - z * (1/1307674368000 - z / 355687428096000))))))));
}

function atan(z: number) {
  const sign = z < 0 ? -1 : 1;
  let x = Math.abs(z);
  const inverse = x > 1;
  if (inverse) x = 1 / x;
  let base = 0;
  if (x > 0.41421356237309503) {
    x = (x - 1) / (x + 1);
    base = pi / 4;
  }
  const sq = -x * x;
  let term = x, sum = x;
  for (let d = 3; d <= 29; d += 2) {
    term *= sq;
    sum += term / d;
  }
  const angle = base + sum;
  return sign * (inverse ? pi / 2 - angle : angle);
}

function atan2(y: number, x: number) {
  if (x > 0) return atan(y / x);
  if (x < 0) return atan(y / x) + (y < 0 || Object.is(y, -0) ? -pi : pi);
  return y > 0 ? pi / 2 : y < 0 ? -pi / 2 : y;
}

const ln2 = Math.LN2;
function exp(x: number) {
  const n = Math.round(x / ln2);
  const r = x - n * ln2;
  let term = 1, result = 1;
  for (let i = 1; i <= 16; i++) {
    term = term * r / i;
    result += term;
  }
  return result * (2 ** n);
}

function pow(base: number, exponent: number): number {
  if (exponent === 0) return 1;
  if (base === 0) return exponent > 0 ? 0 : Infinity;
  // Only positive, finite bases are used by winter simulation.
  if (!(base > 0 && Number.isFinite(base) && Number.isFinite(exponent))) return NaN;
  if (Number.isInteger(exponent) && Math.abs(exponent) <= 64) {
    let n = Math.abs(exponent), term = base, result = 1;
    while (n > 0) {
      if (n % 2) result *= term;
      n = Math.floor(n / 2);
      if (n > 0) term *= term;
    }
    return exponent < 0 ? 1 / result : result;
  }
  let x = base, n = 0;
  while (x >= Math.SQRT2) { x *= .5; n++; }
  while (x < Math.SQRT1_2) { x *= 2; n--; }
  const t = (x - 1) / (x + 1), sq = t * t;
  let power = t, log = t;
  for (let d = 3; d <= 27; d += 2) { power *= sq; log += power / d; }
  return exp(exponent * (2 * log + n * ln2));
}

export const winterMath = {
  hypot: (x: number, y: number) => Math.sqrt(x * x + y * y),
  sin, cos: (x: number) => sin(x + pi / 2), atan2, exp, pow,
} as const;
