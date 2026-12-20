// Small, dependency-free statistics helpers. Everything is deterministic.

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (xs) => xs[Math.floor(next() * xs.length)],
    step: (lo, hi, st) => +(lo + st * Math.floor(next() * (Math.round((hi - lo) / st) + 1))).toFixed(6),
    normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    shuffle: (xs) => {
      const out = [...xs];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

export function normCdf(x) { // Abramowitz & Stegun 7.1.26, |error| < 1.5e-7
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const poly = (((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592;
  const erf = 1 - poly * t * Math.exp(-z * z);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

export function normInv(p) {
  let lo = -8, hi = 8;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (normCdf(m) < p) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

/** Power of a two-sided z test for effect `delta` with standard error `se`. */
export function power(delta, se, alpha = 0.05) {
  if (!(se > 0)) return 0;
  const z = normInv(1 - alpha / 2), d = Math.abs(delta) / se;
  return normCdf(d - z) + normCdf(-d - z);
}

/** (z_{1-a/2} + z_{power})^2, the constant in sample-size formulas. */
export const zSum2 = (pw, alpha = 0.05) => (normInv(1 - alpha / 2) + normInv(pw)) ** 2;

export { solve } from '../public/shared/solve.js';

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

/** Round up to a readable number with two significant digits. */
export function niceUp(x) {
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1);
  return Math.ceil(x / mag - 1e-9) * mag;
}
export const ceilTo = (x, s) => Math.ceil(x / s - 1e-9) * s;
export const pct = (x, d = 0) => `${(100 * x).toFixed(d)}%`;
export const num = (x) => Number(x).toLocaleString('en-US');
