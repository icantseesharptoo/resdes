import { clamp, pct, num } from './stats.js';
import { costOf } from '../public/shared/cost.js';

/** A fatal flaw limits the score to this value, which is below every allowed threshold. */
export const FATAL_CAP = 45;

export const range = (id, label, min, max, step, start, extra = {}) => ({ id, label, type: 'range', min, max, step, start, ...extra });
export const choice = (id, label, options, extra = {}) => ({
  id, label, type: 'choice', options: options.map(([value, text]) => ({ value, label: text })), ...extra,
});
export const multi = (id, label, options, extra = {}) => ({ id, label, type: 'multi', options, ...extra });

export const crit = (label, weight, score, message) => ({ label, weight, score: clamp(score), message });

/** Turn criteria into a result. `fatal` lists reasons why the design cannot be accepted at all. */
export function verdict(criteria, fatal = [], plot = null) {
  const w = criteria.reduce((a, c) => a + c.weight, 0);
  const raw = Math.round((100 * criteria.reduce((a, c) => a + c.weight * c.score, 0)) / w);
  return { score: fatal.length ? Math.min(raw, FATAL_CAP) : raw, criteria, fatal, plot };
}

export function powerCriterion(p, weight, fatal) {
  if (p < 0.65) fatal.push(`Power is only ${pct(p)}: the study would probably miss a real effect.`);
  return crit('Statistical power', weight, p >= 0.795 ? 1 : (p - 0.5) / 0.3,
    p >= 0.795 ? `Power is ${pct(p)}, which meets the usual 80%.` : `Power is ${pct(p)}. Aim for at least 80%.`);
}

export const money = (unit) => (x) => (unit === 'hours' ? `${num(Math.round(x))} hours` : `$${num(Math.round(x))}`);

export function budgetCriterion(method, s, p, weight, fatal) {
  const cost = Math.round(costOf(method, s.cost, p)), { budget, unit } = s.cost, f = money(unit);
  if (cost > budget) fatal.push(`The plan costs ${f(cost)}, but the budget is ${f(budget)}.`);
  return crit('Budget', weight, cost <= budget ? 1 : 1 - (cost / budget - 1) / 0.5,
    cost <= budget ? `The plan uses ${f(cost)} of ${f(budget)}.` : `The plan is over budget by ${f(cost - budget)}.`);
}

/** Score for a choice, from a table {value: [score, message, fatal?]}. */
export function choiceCriterion(label, weight, table, value, fatal) {
  const [score, message, isFatal] = table[value];
  if (isFatal) fatal.push(message);
  return crit(label, weight, score, message);
}

export function curve(fn, lo, hi, n = 60) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / n;
    return [+x.toPrecision(6), +fn(x).toPrecision(5)];
  });
}

/** Check submitted parameters against the published parameter list. Throws on bad input. */
export function readParams(defs, raw) {
  if (!raw || typeof raw !== 'object') throw new Error('The design is missing.');
  const out = {};
  for (const d of defs) {
    const v = raw[d.id];
    if (d.type === 'range') {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Set a value for “${d.label}”.`);
      if (v < d.min - 1e-9 || v > d.max + 1e-9) throw new Error(`“${d.label}” must be between ${d.min} and ${d.max}.`);
      if (Number.isInteger(d.step) && !Number.isInteger(v)) throw new Error(`“${d.label}” must be a whole number.`);
      out[d.id] = v;
    } else if (d.type === 'choice') {
      if (!d.options.some((o) => o.value === v)) throw new Error(`Choose an option for “${d.label}”.`);
      out[d.id] = v;
    } else {
      if (!Array.isArray(v) || v.some((x) => !d.options.some((o) => o.value === x))) throw new Error(`Check your selection for “${d.label}”.`);
      out[d.id] = [...new Set(v)];
    }
  }
  return out;
}
