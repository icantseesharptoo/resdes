import { CASES, METHOD_IDS, FIELD_IDS } from '../engine/index.js';

const list = (v, allowed) => [...new Set(String(v ?? '').split(',').map((x) => x.trim()).filter((x) => allowed.includes(x)))];
const int = (v, lo, hi, dflt) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

export const PRACTICE = { threshold: 70, attempts: 5 };

/**
 * Read an assignment from LTI custom parameters (all values are strings), for example
 *   cases=classsize,merit   random=3   methods=rct,rd   fields=cs   threshold=70   attempts=4   grading=accepted
 * Unknown values are ignored. Without any case or random study, the assignment has three random studies.
 */
export function readConfig(custom = {}) {
  const cases = list(custom.cases, CASES.map((c) => c.id));
  let random = int(custom.random, 0, 12, 0);
  if (!cases.length && !random) random = 3;
  const methods = list(custom.methods, METHOD_IDS), fields = list(custom.fields, FIELD_IDS);
  return {
    cases, random,
    methods: methods.length ? methods : METHOD_IDS,
    fields: fields.length ? fields : FIELD_IDS,
    threshold: int(custom.threshold, 50, 95, PRACTICE.threshold), // must stay above FATAL_CAP
    attempts: int(custom.attempts, 1, 10, 4),
    grading: custom.grading === 'score' ? 'score' : 'accepted',
  };
}

/** The same assignment as LTI custom parameters. */
export const toCustom = (c) => ({
  cases: c.cases.join(','), random: String(c.random), methods: c.methods.join(','), fields: c.fields.join(','),
  threshold: String(c.threshold), attempts: String(c.attempts), grading: c.grading,
});

/** Grade from 0 to 100 for a list of studies {case_id, status, best}. */
export function gradeOf(config, studies) {
  const total = config.cases.length + config.random;
  const points = (s) => (config.grading === 'score' ? s.best / 100 : s.status === 'accepted' ? 1 : 0);
  const fixed = studies.filter((s) => config.cases.includes(s.case_id)).map(points);
  const random = studies.filter((s) => !s.case_id).map(points).sort((a, b) => b - a).slice(0, config.random);
  return Math.round((100 * [...fixed, ...random].reduce((a, b) => a + b, 0)) / total);
}
