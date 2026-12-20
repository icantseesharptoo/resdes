import { ceilTo, niceUp, num, pct, clamp } from '../stats.js';
import { range, choice, verdict, budgetCriterion, choiceCriterion, crit, curve } from '../common.js';
import { costOf } from '../../public/shared/cost.js';

const GAIN = [0, 0.4, 0.65, 0.8, 0.87]; // response gained by reminders, relative to the first wave
const rate = (s, k) => s.r0 * (1 + GAIN[k]);

/** Completed interviews per stratum and the margin of error for a given plan. */
function plan(s, p, invites = p.invites) {
  const rr = rate(s, p.reminders), N = s.population;
  if (p.method === 'strat') {
    const n = s.shares.map((w) => Math.min(invites / s.shares.length, w * N) * rr);
    return { rr, n, moe: 1.96 * Math.sqrt(s.shares.reduce((a, w, i) => a + (w ** 2 * 0.25) / n[i], 0)) };
  }
  const total = Math.min(invites, N) * rr;
  return { rr, n: s.shares.map((w) => w * total), moe: 1.96 * Math.sqrt(0.25 / total) };
}

export default {
  id: 'survey',
  title: 'Survey and sampling',
  week: 8,
  blurb: 'Plan whom to ask, how many, and how often to remind them.',
  templates: [
    { field: 'cs', title: 'Open-source maintainers', people: 'maintainers', groups: ['North America and Europe', 'Asia', 'Latin America', 'Africa'], story: 'A foundation wants to know how many maintainers use AI assistants. It has a full list with e-mail addresses.', question: 'What share of maintainers uses an AI assistant?', invite: 2, reminder: 0.5 },
    { field: 'cs', title: 'Accessibility at work', people: 'programmers', groups: ['No disability reported', 'Low vision', 'Motor impairment', 'Blind'], story: 'A professional society asks programmers if their tools are accessible. Its member register records access needs that members chose to share.', question: 'What share of programmers finds the tools accessible?', invite: 3, reminder: 1 },
    { field: 'econ', title: 'Street vendors and cash', people: 'licensed vendors', groups: ['Food', 'Clothing', 'Repairs', 'Books'], story: 'A city wants to know how many street vendors accept digital payments. The licence office has a complete register.', question: 'What share of vendors accepts digital payments?', invite: 6, reminder: 2 },
    { field: 'econ', title: 'Household debt', people: 'households', groups: ['City', 'Town', 'Village', 'Remote area'], story: 'A central bank measures how many households are behind on payments. The address register covers the whole country.', question: 'What share of households is behind on payments?', invite: 8, reminder: 3 },
    { field: 'ped', title: 'Teacher workload', people: 'teachers', groups: ['Public schools', 'Private schools', 'Vocational schools', 'Special schools'], story: 'A ministry asks how many teachers think about leaving the profession. It has the staff list of every school.', question: 'What share of teachers thinks about leaving?', invite: 4, reminder: 1 },
    { field: 'ped', title: 'First-generation students', people: 'students', groups: ['Both parents graduated', 'One parent graduated', 'No parent graduated', 'Grew up in care'], story: 'A university wants to know how many students feel that they belong. The student office holds the full enrolment list.', question: 'What share of students feels that they belong?', invite: 1, reminder: 0.5 },
  ],

  build(t, r) {
    const shares = t.shares ?? r.pick([[0.55, 0.3, 0.1, 0.05], [0.6, 0.24, 0.12, 0.04], [0.5, 0.3, 0.14, 0.06]]);
    const r0 = t.r0 ?? r.step(0.2, 0.32, 0.02), moe = t.moe ?? r.step(0.04, 0.05, 0.005);
    const s = { shares, r0, moe, cost: { invite: t.invite, reminder: t.reminder, unit: '$' } };
    const deff = shares.length * shares.reduce((a, w) => a + w * w, 0);
    const need = ((0.25 * 1.96 ** 2) / moe ** 2) * deff;
    s.refInvites = ceilTo((1.03 * need) / rate(s, 2), 20);
    s.population = niceUp((s.refInvites / shares.length / shares.at(-1)) * r.step(1.6, 3, 0.2));
    s.minGroup = Math.floor((0.85 * need) / shares.length / 5) * 5;
    s.minRate = Math.floor(rate(s, 2) * 100) / 100;
    s.cost.budget = niceUp(1.1 * costOf('survey', s.cost, { invites: s.refInvites, reminders: 2 }));
    return {
      ...s,
      title: t.title, field: t.field, story: t.story, question: t.question, smallest: t.groups.at(-1),
      facts: [
        ['Population', `${num(s.population)} ${t.people}`],
        ['Margin of error wanted', `at most ±${+(moe * 100).toFixed(1)} points (95% confidence)`],
        ['Small group', `At least ${s.minGroup} answers from: ${t.groups.at(-1)}`],
        ['Response rate by number of reminders', GAIN.map((_, k) => `${k}: ${pct(rate(s, k))}`).join(', ')],
        ['Response rate wanted', `at least ${pct(s.minRate)}`],
        ['Cost', `$${t.invite} per invitation and $${t.reminder} per reminder to each person`],
        ['Budget', `$${num(s.cost.budget)}`],
      ],
      params: [
        choice('method', 'How will you choose people?', [
          ['open', 'Share an open link on social media'],
          ['snowball', 'Ask the first participants to invite their friends'],
          ['srs', 'Simple random sample from the full list'],
          ['strat', 'Stratified random sample with the same number from each group']]),
        range('invites', 'People invited', 50, niceUp(s.refInvites * 3), 10, 50, { unit: t.people }),
        range('reminders', 'Reminders', 0, 4, 1, 0, { unit: 'reminders' }),
        choice('weights', 'Will you weight the answers?', [
          ['no', 'No: every answer counts the same'],
          ['yes', 'Yes: weight the groups back to their true shares']]),
      ],
      visual: { type: 'strata', groups: t.groups.map((name, i) => ({ name, share: shares[i] })), gain: GAIN, r0, population: s.population },
      help: 'Answers = invitations × response rate. Margin of error ≈ 1.96 × √(0.25 ÷ answers) for a simple random sample. Equal numbers from unequal groups raise the variance by the factor (number of groups) × Σ share².',
    };
  },

  evaluate(s, p) {
    const fatal = [], o = plan(s, p), small = Math.floor(o.n.at(-1) + 1e-6);
    const pts = (x) => `±${(100 * x).toFixed(1)} points`;
    if (o.moe > s.moe * 1.35) fatal.push(`The margin of error is ${pts(o.moe)}, far from the ${pts(s.moe)} that was asked for.`);
    const criteria = [
      choiceCriterion('Sampling method', 25, {
        strat: [1, 'Every person has a known chance to be chosen, and each group is well represented.'],
        srs: [0.6, 'Every person has the same chance, but small groups will be rare in the sample.'],
        open: [0, 'People choose themselves. A large number of answers does not repair this.', true],
        snowball: [0, 'Friends resemble each other, and nobody has a known chance to be chosen.', true],
      }, p.method, fatal),
      crit('Margin of error', 25, o.moe <= s.moe * 1.005 ? 1 : 1 - (o.moe / s.moe - 1) / 0.35, `The margin of error is about ${pts(o.moe)}. The target is ${pts(s.moe)}.`),
      crit('Small group', 15, small >= s.minGroup ? 1 : small / s.minGroup - 0.1, `About ${num(small)} answers from “${s.smallest}”. You need ${s.minGroup}.`),
      crit('Response rate', 10, o.rr >= s.minRate ? 1 : clamp(1 - (s.minRate - o.rr) / 0.12), `About ${pct(o.rr)} will answer. The target is ${pct(s.minRate)}.`),
      p.method === 'strat'
        ? choiceCriterion('Weighting', 15, {
          yes: [1, 'Small groups were sampled more heavily, and the weights correct this in the total.'],
          no: [0, 'You sampled small groups more heavily. Without weights they count too much in the total.', true],
        }, p.weights, fatal)
        : choiceCriterion('Weighting', 15, {
          yes: [1, 'Weights can correct for groups that answer less often.'],
          no: [0.4, 'Some groups answer less often than others. Weights would correct part of this.'],
        }, p.weights, fatal),
      budgetCriterion('survey', s, p, 10, fatal),
    ];
    return verdict(criteria, fatal, {
      title: 'Margin of error by invitations, with your other choices', x: 'People invited', y: 'Margin of error', target: s.moe, percent: true,
      points: curve((x) => plan(s, p, x).moe, 50, s.params[1].max), mine: [p.invites, o.moe],
    });
  },

  reference: (s) => ({ method: 'strat', invites: s.refInvites, reminders: 2, weights: 'yes' }),
};
