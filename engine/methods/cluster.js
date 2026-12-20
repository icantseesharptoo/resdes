import { power, zSum2, clamp, niceUp, num } from '../stats.js';
import { range, choice, verdict, powerCriterion, budgetCriterion, choiceCriterion, curve } from '../common.js';
import { costOf } from '../../public/shared/cost.js';

const seOf = (s, k, m) => s.sd * Math.sqrt((2 * (1 + (m - 1) * s.icc)) / (k * m));

export default {
  id: 'cluster',
  title: 'Cluster randomized trial',
  week: 6,
  blurb: 'Decide what to randomize when people in one group influence each other.',
  templates: [
    { field: 'cs', title: 'Pair programming', person: 'developer', group: 'team', groups: 'teams', story: 'A software firm wants to test pair programming. Developers in a team work on the same code, so any new habit spreads inside the team.', outcome: 'defects found per release', sd: 6, dp: 1, cluster: 600, unit: 40, mMax: 12 },
    { field: 'cs', title: 'Security training in labs', person: 'employee', group: 'office', groups: 'offices', story: 'A company tests a phishing game. People in the same office talk about it at lunch, so colleagues learn from each other.', outcome: 'phishing test score', sd: 18, dp: 1, cluster: 450, unit: 15, mMax: 30 },
    { field: 'econ', title: 'Village savings groups', person: 'household', group: 'village', groups: 'villages', story: 'A charity starts savings groups and measures household spending. Neighbours lend to each other, so money reaches families who did not join.', outcome: 'weekly spending ($)', sd: 25, dp: 0, cluster: 900, unit: 22, mMax: 30 },
    { field: 'econ', title: 'Market price boards', person: 'trader', group: 'market', groups: 'markets', story: 'A ministry puts digital price boards in markets to see if traders earn more. Every trader in a market can read the board.', outcome: 'weekly profit ($)', sd: 40, dp: 0, cluster: 700, unit: 18, mMax: 25 },
    { field: 'ped', title: 'Peer tutoring', person: 'pupil', group: 'class', groups: 'classes', story: 'Schools try peer tutoring in mathematics. Pupils in one class help each other, so a class cannot be split into treated and untreated pupils.', outcome: 'test points', sd: 12, dp: 1, cluster: 350, unit: 12, mMax: 28 },
    { field: 'ped', title: 'Morning reading', person: 'pupil', group: 'school', groups: 'schools', story: 'A district wants to test a quiet reading period at the start of the day. The timetable changes for the whole school at once.', outcome: 'reading score', sd: 15, dp: 1, cluster: 1200, unit: 10, mMax: 60 },
  ],

  build(t, r) {
    const d = t.d ?? r.step(0.25, 0.5, 0.05), icc = t.icc ?? r.step(0.05, 0.2, 0.05);
    const effect = +(d * t.sd).toFixed(t.dp);
    const s = { effect, sd: t.sd, icc, cost: { cluster: t.cluster, person: t.unit, unit: '$' } };
    const m = Math.round(clamp(Math.sqrt((t.cluster / t.unit) * ((1 - icc) / icc)), 4, t.mMax));
    const k = Math.ceil((2 * t.sd ** 2 * (1 + (m - 1) * icc) * zSum2(0.85)) / (m * effect ** 2));
    s.ref = { k, m };
    s.cost.budget = niceUp(1.12 * costOf('cluster', s.cost, { k, m }));
    return {
      ...s,
      title: t.title, field: t.field, story: t.story,
      question: `Does the programme change ${t.outcome}?`,
      groupName: t.groups, personName: t.person,
      facts: [
        ['Smallest effect worth finding', `${effect} ${t.outcome}`],
        ['Standard deviation of the outcome', `${t.sd}`],
        ['Intraclass correlation (ICC)', `${icc}: how similar people in one ${t.group} are`],
        [`People available per ${t.group}`, `up to ${t.mMax}`],
        ['Cost', `$${t.cluster} per ${t.group}, plus $${t.unit} per ${t.person}`],
        ['Budget', `$${num(s.cost.budget)}`],
      ],
      params: [
        choice('level', 'What will you randomize?', [
          ['person', `Each ${t.person}, inside every ${t.group}`],
          ['volunteer', `Nothing: treat the ${t.groups} that volunteer`],
          ['group', `Whole ${t.groups}`]]),
        range('k', `Number of ${t.groups} in each arm`, 2, Math.max(20, niceUp(k * 3)), 1, 2, { unit: t.groups }),
        range('m', `People measured per ${t.group}`, 1, t.mMax, 1, 1, { unit: 'people' }),
        choice('analysis', 'How will you analyse the data?', [
          ['ignore', `Ordinary regression, every ${t.person} counts as independent`],
          ['mixed', `Multilevel model with a ${t.group} level`],
          ['last', `Keep one ${t.person} per ${t.group} and drop the rest`]]),
      ],
      visual: { type: 'clusters', group: t.group, groups: t.groups, person: t.person },
      help: 'Variance of the effect = 2 × SD² × (1 + (m − 1) × ICC) ÷ (k × m), with k groups per arm and m people per group. Power reaches 80% when the effect is about 2.8 standard errors. These are normal approximations.',
    };
  },

  evaluate(s, p) {
    const fatal = [];
    const pwAt = (k) => power(s.effect, p.analysis === 'last' ? seOf(s, k, 1) : seOf(s, k, p.m));
    const pw = pwAt(p.k);
    const deff = 1 + (p.m - 1) * s.icc;
    const criteria = [
      choiceCriterion('Level of randomization', 30, {
        group: [1, 'Randomizing whole groups keeps the treatment from leaking into the control arm.'],
        person: [0, 'The treatment spreads inside a group, so the control people would be partly treated.', true],
        volunteer: [0, 'Groups that volunteer differ from groups that do not, so the comparison is unfair.', true],
      }, p.level, fatal),
      powerCriterion(pw, 35, fatal),
      choiceCriterion('Analysis', 20, {
        mixed: [1, `The analysis respects the groups. Here each person counts as only ${(1 / deff).toFixed(2)} of an independent one.`],
        ignore: [0, 'People in one group resemble each other. Treating them as independent makes the standard errors too small.', true],
        last: [0.4, 'This is honest, but it throws away data you paid for.'],
      }, p.analysis, fatal),
      budgetCriterion('cluster', s, p, 15, fatal),
    ];
    return verdict(criteria, fatal, {
      title: `Power by number of ${s.groupName}, with ${p.m} people in each`, x: `${s.groupName} per arm`, y: 'Power', target: 0.8, percent: true,
      points: curve(pwAt, 2, s.params[1].max), mine: [p.k, pw],
    });
  },

  reference: (s) => ({ level: 'group', k: s.ref.k, m: s.ref.m, analysis: 'mixed' }),
};
