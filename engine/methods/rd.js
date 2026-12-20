import { solve, num } from '../stats.js';
import { range, choice, verdict, choiceCriterion, crit, curve } from '../common.js';

const BINS = 40;

/** Outcome without treatment, in SD units; u is the distance to the cutoff (-1 … 1). */
const truth = (s, u) => s.slope * u + Math.sign(u) * s.amp * (1 - Math.cos(s.omega * u));

/** Bias and variance (in SD units) of the estimated jump, for a uniform kernel of width h. */
export function rmse(s, h, order, hole = 0) {
  let bias = 0, variance = 0;
  for (const side of [-1, 1]) {
    const G = 40, k = order + 1, xs = [], w = (s.n / 2) * ((h - hole) / G);
    if (h <= hole) return Infinity;
    for (let i = 0; i < G; i++) xs.push(hole + ((h - hole) * (i + 0.5)) / G);
    // Work in units of h to keep the normal equations well conditioned.
    const A = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => xs.reduce((t, x) => t + w * (x / h) ** (a + b), 0)));
    const b = Array.from({ length: k }, (_, a) => xs.reduce((t, x) => t + w * (x / h) ** a * truth(s, side * x), 0));
    const beta = solve(A, b), inv = solve(A, [1, ...Array(order).fill(0)]);
    if (!beta || !inv) return Infinity;
    bias += side * beta[0];
    variance += inv[0];
  }
  return Math.sqrt(bias ** 2 + variance);
}

export default {
  id: 'rd',
  title: 'Regression discontinuity',
  week: 7,
  blurb: 'Compare people just above and just below a cutoff, with a sensible window.',
  templates: [
    { field: 'cs', title: 'Review badge', people: 'developers', running: 'reputation points', cutoff: 2000, half: 1000, outcome: 'reviews written per month', base: 20, sd: 6, story: 'A question-and-answer site gives a reviewer badge to developers with at least 2,000 reputation points.', treat: 'the badge' },
    { field: 'cs', title: 'Automatic merge', people: 'code changes', running: 'test coverage (%)', cutoff: 80, half: 20, outcome: 'days until the next bug', base: 45, sd: 12, story: 'A repository merges a code change without a human reviewer when its test coverage is at least 80%.', treat: 'automatic merging' },
    { field: 'econ', title: 'Small-firm subsidy', people: 'firms', running: 'application score', cutoff: 60, half: 40, outcome: 'sales growth (%)', base: 8, sd: 5, story: 'A ministry ranks applications from small firms. Firms with a score of at least 60 can receive a subsidy.', treat: 'the subsidy' },
    { field: 'econ', title: 'Old-age pension', people: 'adults', running: 'age in months from 65', cutoff: 0, half: 60, outcome: 'spending on food ($ per week)', base: 70, sd: 16, story: 'People can receive a pension once they turn 65. Researchers study how food spending changes.', treat: 'the pension' },
    { field: 'ped', title: 'Remedial class', people: 'students', running: 'points on the placement test', cutoff: 50, half: 30, outcome: 'final exam score', base: 62, sd: 11, story: 'Students with at least 50 points on a placement test enter the advanced course. The others take a preparatory course first.', treat: 'the advanced course' },
    { field: 'ped', title: 'Honours list', people: 'students', running: 'grade average (0–100)', cutoff: 85, half: 15, outcome: 'credits earned next year', base: 48, sd: 7, story: 'A university puts students with an average of at least 85 on the honours list and asks whether the praise motivates them.', treat: 'the honours list' },
  ],

  build(t, r) {
    const s = { n: t.n ?? r.step(1200, 2400, 200), slope: r.step(0.4, 0.9, 0.1), amp: r.pick([-1, 1]) * r.step(0.35, 0.5, 0.05), omega: 5 };
    const heap = t.heap ?? r.next() < 0.5, fuzzy = t.fuzzy ?? r.next() < 0.5;
    const tau = r.step(0.35, 0.6, 0.05), up = fuzzy ? r.step(0.6, 0.8, 0.05) : 1, down = fuzzy ? r.step(0.05, 0.15, 0.05) : 0;
    const bins = Array.from({ length: BINS }, (_, i) => {
      const u = -1 + (2 * i + 1) / BINS, edge = Math.abs(u) < 1.01 / BINS;
      let count = s.n / BINS; count += Math.sqrt(count) * r.normal() * 0.8;
      if (heap && edge) count *= u > 0 ? 2.1 : 0.3;
      count = Math.max(4, Math.round(count));
      const y = truth(s, u) + tau * (u >= 0 ? up : down) + (heap && edge && u > 0 ? 0.35 : 0) + r.normal() / Math.sqrt(count);
      return { x: +(t.cutoff + u * t.half).toFixed(3), y: +(t.base + t.sd * y).toFixed(2), n: count };
    });
    const hole = heap ? 2 / BINS : 0;
    let best = { v: Infinity };
    for (let h = 0.1; h <= 1.001; h += 0.02) for (const order of [1, 2]) {
      const v = rmse(s, h, order, hole);
      if (v < best.v) best = { v, h: +h.toFixed(2), order };
    }
    const step = t.half / 20;
    const name = t.running;
    return {
      ...s, heap, fuzzy, hole, best, half: t.half, sd: t.sd, step,
      title: t.title, field: t.field, story: t.story,
      question: `What is the effect of ${t.treat} on ${t.outcome}?`,
      facts: [
        ['Data', `${num(bins.reduce((a, b) => a + b.n, 0))} ${t.people}, grouped in the chart into ${BINS} bins`],
        ['Cutoff', `${num(t.cutoff)} (${name})`],
        ['Who gets the treatment', fuzzy
          ? `${Math.round(up * 100)}% of ${t.people} above the cutoff and ${Math.round(down * 100)}% of those below it`
          : `All ${t.people} above the cutoff and none below it`],
      ],
      params: [
        range('h', 'Window on each side of the cutoff', step * 2, t.half, step, t.half, { unit: name }),
        choice('order', 'Shape of the fitted line', [['1', 'Straight line on each side'], ['2', 'Quadratic curve on each side'], ['3', 'Cubic curve'], ['4', 'Fourth-order curve']]),
        choice('density', 'What will you do about sorting around the cutoff?', [
          ['skip', 'Nothing: a rule with a cutoff is always fair'],
          ['keep', 'Check the number of cases near the cutoff, find no problem, keep all data'],
          ['donut', 'Check the number of cases near the cutoff, find a jump, leave out the nearest cases']]),
        choice('estimator', 'Which estimator fits?', [
          ['sharp', 'Sharp: the jump in the outcome is the effect'],
          ['fuzzy', 'Fuzzy: divide the jump in the outcome by the jump in treatment']]),
      ],
      visual: { type: 'scatter', running: name, outcome: t.outcome, people: t.people, cutoff: t.cutoff, half: t.half, bins, binWidth: (2 * t.half) / BINS },
      help: 'A wide window uses more data but bends the line away from the truth near the cutoff. A narrow window follows the data closely but is noisy. Move the window and watch how well the line fits near the cutoff. The bars under the chart show how many cases lie in each bin.',
    };
  },

  evaluate(s, p) {
    const fatal = [], h = p.h / s.half, order = Number(p.order);
    const err = rmse(s, h, order, s.hole), ratio = s.best.v / err;
    const tooWide = h > s.best.h;
    const fitScore = (ratio - 0.6) / 0.25;
    if (ratio < 0.7) fatal.push(tooWide ? 'The window is far too wide for this line: the curve away from the cutoff distorts the jump.' : 'The window is far too narrow: too few cases remain for a stable estimate.');
    const criteria = [
      crit('Window and fit', 40, fitScore, ratio >= 0.85
        ? 'The window balances bias and noise well.'
        : tooWide ? 'A narrower window, or a more suitable line, would reduce the bias.' : 'A wider window would reduce the noise.'),
      choiceCriterion('Shape of the line', 15, {
        1: [1, 'A straight line inside a limited window is the standard choice.'],
        2: [1, 'A quadratic curve is acceptable, usually with a somewhat wider window.'],
        3: [0, 'High-order curves react to points far from the cutoff and give misleading jumps.', true],
        4: [0, 'High-order curves react to points far from the cutoff and give misleading jumps.', true],
      }, p.order, fatal),
      choiceCriterion('Sorting around the cutoff', 25, s.heap ? {
        donut: [1, 'There are too many cases just above the cutoff. Leaving out the nearest ones is a sensible repair.'],
        keep: [0, 'Look again at the bars: the number of cases jumps at the cutoff. Some people may have influenced their score.', true],
        skip: [0, 'If people can influence their score, those just above and just below are no longer alike.', true],
      } : {
        keep: [1, 'The number of cases runs smoothly through the cutoff.'],
        donut: [0.2, 'The bars show no clear jump, so you throw away the most useful cases.'],
        skip: [0, 'People may influence their score. Always check the number of cases around the cutoff.'],
      }, p.density, fatal),
      choiceCriterion('Estimator', 20, s.fuzzy ? {
        fuzzy: [1, 'The cutoff changes the chance of treatment, so the jump must be scaled.'],
        sharp: [0, 'Some people above the cutoff are untreated and some below are treated, so the raw jump is not the effect of the treatment.', true],
      } : {
        sharp: [1, 'The cutoff decides the treatment completely.'],
        fuzzy: [0.6, 'This works, but it is not needed: the cutoff decides the treatment completely.'],
      }, p.estimator, fatal),
    ];
    return verdict(criteria, fatal, {
      title: 'Expected error of the estimate by window, with your line', x: 'Window on each side', y: 'Expected error (SD of the outcome)',
      points: curve((x) => Math.min(1, rmse(s, x / s.half, order, s.hole)), s.step * 2, s.half, 40), mine: [p.h, Math.min(1, err)],
    });
  },

  reference: (s) => ({ h: Math.round((s.best.h * s.half) / s.step) * s.step, order: String(s.best.order), density: s.heap ? 'donut' : 'keep', estimator: s.fuzzy ? 'fuzzy' : 'sharp' }),
};
