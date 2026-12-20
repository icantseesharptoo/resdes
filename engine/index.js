import { rng } from './stats.js';
import { readParams } from './common.js';
import { CASES } from './cases.js';
import choose from './methods/choose.js';
import adjust from './methods/adjust.js';
import rct from './methods/rct.js';
import cluster from './methods/cluster.js';
import did from './methods/did.js';
import rd from './methods/rd.js';
import iv from './methods/iv.js';
import survey from './methods/survey.js';
import qual from './methods/qual.js';

const LIST = [choose, adjust, rct, cluster, did, rd, iv, survey, qual]; // course order
export const METHODS = Object.fromEntries(LIST.map((m) => [m.id, m]));
export const METHOD_IDS = LIST.map((m) => m.id);
export const FIELDS = { cs: 'Computer science', econ: 'Economics', ped: 'Pedagogy' };
export const FIELD_IDS = Object.keys(FIELDS);
export { CASES };

/** Build a fixed case. */
export function buildCase(id) {
  const c = CASES.find((x) => x.id === id);
  if (!c) return null;
  return { method: c.method, caseId: id, inspired: c.inspired, ...METHODS[c.method].build(c.template, rng(c.seed)) };
}

/** Build a random study. The same method, field and seed always give the same study. */
export function buildRandom(method, field, seed) {
  const m = METHODS[method], r = rng(seed);
  for (let i = 0; i < 4; i++) r.next();
  return { method, ...m.build(r.pick(m.templates.filter((t) => t.field === field)), r) };
}

/** What a student may see before solving a study. Everything else stays on the server. */
export function publicView(s) {
  const m = METHODS[s.method];
  return {
    method: s.method, methodTitle: m.title, week: m.week, field: s.field, caseId: s.caseId ?? null, inspired: s.inspired ?? null,
    title: s.title, story: s.story, question: s.question, facts: s.facts, params: s.params, visual: s.visual, help: s.help,
    cost: s.cost ?? null,
  };
}

export function grade(s, raw) {
  const params = readParams(s.params, raw);
  return { params, result: METHODS[s.method].evaluate(s, params) };
}

export const reference = (s) => METHODS[s.method].reference(s);

export const catalog = () => ({
  fields: FIELDS,
  methods: LIST.map(({ id, title, week, blurb }) => ({ id, title, week, blurb })),
  cases: CASES.map((c) => ({ id: c.id, method: c.method, field: c.template.field, title: c.template.title, inspired: c.inspired })),
});
