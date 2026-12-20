import { power, zSum2, ceilTo, niceUp, num } from '../stats.js';
import { range, choice, verdict, powerCriterion, budgetCriterion, choiceCriterion, crit, curve } from '../common.js';
import { costOf } from '../../public/shared/cost.js';

const WHY = {
  good: 'This instrument moves the treatment, is close to random, and has no other route to the outcome.',
  weak: 'This instrument barely moves the treatment. Weak instruments give unstable and misleading estimates.',
  direct: 'This instrument can affect the outcome directly, not only through the treatment.',
  chosen: 'People choose this themselves, so it carries the same hidden differences as the treatment.',
};

export default {
  id: 'iv',
  title: 'Instrumental variables',
  week: 7,
  blurb: 'Find a source of variation that changes the treatment and nothing else.',
  // instruments: [good, weak, direct, chosen]
  templates: [
    { field: 'cs', title: 'Does continuous integration reduce bugs?', story: 'Projects that adopt continuous integration (CI) also tend to have more skilled teams. You have records from a code host.', x: 'CI use', y: 'bugs per release', instruments: ['A random subset of projects received free CI minutes from the host', 'The weekday on which the project was created', 'The number of testers in the project team', 'Whether the team asked to join a CI beta programme'] },
    { field: 'cs', title: 'Does two-factor login prevent account theft?', story: 'Careful users turn on two-factor login more often, and they are also safer for other reasons. You have account records.', x: 'two-factor use', y: 'account theft', instruments: ['A sign-up test that showed a two-factor prompt to a random half of users', 'The last digit of the user number, which set the colour of the settings menu', 'An email that warned users about current phishing attacks', 'Whether the user opened the security help page'] },
    { field: 'econ', title: 'Does a loan help a small firm grow?', story: 'Firms that get loans were often growing already. A bank shares its application records.', x: 'getting a loan', y: 'sales growth', instruments: ['Applications are assigned at random to officers, and some officers approve more often', 'The order of the files on the desk that morning', 'The interest rates in the region, which also change what customers buy', 'Whether the owner asked for a second meeting'] },
    { field: 'econ', title: 'Does training raise wages?', story: 'Workers who sign up for training are often more motivated. An employment office has records for all eligible workers.', x: 'training', y: 'wages', instruments: ['A lottery that decided who was offered a free place', 'The colour of the invitation letter, chosen at random', 'The distance to the city, where wages are also higher', 'Whether the worker attended the information evening'] },
    { field: 'ped', title: 'Do study groups improve grades?', story: 'Students who join study groups may already be more engaged. The university has registration data for a first-year course.', x: 'joining a study group', y: 'final grade', instruments: ['A random draw that gave some students a reserved place in a study group', 'The first letter of the family name, which sets the order of a notice list', 'Having the lecturer who runs the groups as a personal tutor', 'Whether the student filled in the interest form'] },
    { field: 'ped', title: 'Does preschool help later reading?', story: 'Families who use preschool differ from families who do not. A city has records on children and later reading tests.', x: 'preschool', y: 'reading score', instruments: ['Oversubscribed preschools held lotteries for their places', 'The month in which the leaflet was printed', 'Income of the family, which decides the preschool fee', 'Whether the parents visited the preschool in advance'] },
  ],

  build(t, r) {
    const rGood = t.strength ?? r.step(0.2, 0.35, 0.05), effect = t.effect ?? r.step(0.25, 0.4, 0.05);
    const strength = { good: rGood, weak: r.step(0.01, 0.02, 0.01), direct: +(rGood + r.step(0.05, 0.1, 0.05)).toFixed(2), chosen: +(rGood + r.step(0.1, 0.2, 0.05)).toFixed(2) };
    const kinds = ['good', 'weak', 'direct', 'chosen'];
    const list = r.shuffle(kinds.map((kind, i) => ({ kind, text: t.instruments[i], r: strength[kind] }))).map((x, i) => ({ ...x, value: 'ABCD'[i] }));
    const refN = ceilTo(zSum2(0.86) / (rGood * effect) ** 2, 50);
    const record = t.record ?? r.pick([1, 2, 4]);
    const cost = { record, unit: '$' };
    cost.budget = niceUp(1.12 * costOf('iv', cost, { n: refN }));
    return {
      effect, list, refN, cost,
      title: t.title, field: t.field, story: t.story,
      question: `What is the effect of ${t.x} on ${t.y}?`,
      facts: [
        ['Expected effect', `${effect} SD of the outcome per SD of the treatment`],
        ['Who reacts', 'Any instrument changes the behaviour of some people only'],
        ['Cost per record', `$${record}`],
        ['Budget', `$${num(cost.budget)}`],
      ],
      params: [
        choice('instrument', 'Which instrument will you use?', list.map((x) => [x.value, `${x.value}. ${x.text}`])),
        range('n', 'Records to buy', 100, niceUp(refN * 3.5), 50, 100, { unit: 'records' }),
        choice('estimator', 'Which estimator?', [
          ['ols', 'Ordinary regression of the outcome on the treatment'],
          ['both', 'Ordinary regression with the instrument added as a control'],
          ['tsls', 'Two-stage least squares']]),
        choice('claim', 'For whom does the result hold?', [
          ['all', 'For everyone in the population'],
          ['treated', 'For everyone who received the treatment'],
          ['compliers', 'For people whose treatment was changed by the instrument']]),
      ],
      visual: { type: 'instruments', x: t.x, y: t.y, items: list.map(({ value, r: strengthR }) => ({ value, r: strengthR })) },
      help: 'r is the correlation between instrument and treatment. First-stage F ≈ n × r² ÷ (1 − r²); above 10 is the classic rule of thumb, and many methodologists now ask for much more. Standard error of the 2SLS effect (in SD units) ≈ 1 ÷ (r × √n).',
    };
  },

  evaluate(s, p) {
    const fatal = [], z = s.list.find((x) => x.value === p.instrument);
    const pwAt = (n) => power(s.effect, 1 / (z.r * Math.sqrt(n)));
    const F = (p.n * z.r ** 2) / (1 - z.r ** 2);
    if (z.kind !== 'good') fatal.push(WHY[z.kind]);
    const criteria = [
      crit('Instrument', 35, z.kind === 'good' ? 1 : 0, WHY[z.kind]),
      crit('First stage', 10, F >= 10 ? 1 : F / 10, `The first-stage F is about ${F < 10 ? F.toFixed(1) : num(Math.round(F))}. The rule of thumb is at least 10.`),
      powerCriterion(pwAt(p.n), 20, fatal),
      choiceCriterion('Estimator', 15, {
        tsls: [1, 'Two-stage least squares uses only the variation that comes from the instrument.'],
        ols: [0, 'Ordinary regression ignores the instrument, so the hidden differences remain.', true],
        both: [0, 'Adding the instrument as a control removes the clean variation and keeps the problematic part.', true],
      }, p.estimator, fatal),
      choiceCriterion('Claim', 10, {
        compliers: [1, 'The estimate describes the people whom the instrument moved.'],
        all: [0, 'The instrument says nothing about people it did not move.'],
        treated: [0.2, 'Some treated people would have been treated anyway. The instrument says nothing about them.'],
      }, p.claim, fatal),
      budgetCriterion('iv', s, p, 10, fatal),
    ];
    return verdict(criteria, fatal, {
      title: 'Power by number of records, with your instrument', x: 'Records', y: 'Power', target: 0.8, percent: true,
      points: curve(pwAt, 100, s.params[1].max), mine: [p.n, pwAt(p.n)],
    });
  },

  reference: (s) => ({ instrument: s.list.find((x) => x.kind === 'good').value, n: s.refN, estimator: 'tsls', claim: 'compliers' }),
};
