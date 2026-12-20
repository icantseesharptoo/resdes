import { power, zSum2, ceilTo, niceUp, pct, num } from '../stats.js';
import { range, choice, verdict, powerCriterion, budgetCriterion, choiceCriterion, curve } from '../common.js';
import { costOf } from '../../public/shared/cost.js';

const seOf = (s, p, n = p.n) => {
  const kept = n * (1 - s.attrition), w = p.share / 100;
  const sd = s.sd * Math.sqrt(1 - (p.analysis === 'adjust' ? s.r ** 2 : 0));
  return sd * Math.sqrt(1 / (kept * w) + 1 / (kept * (1 - w)));
};

export default {
  id: 'rct',
  title: 'Randomized experiment',
  week: 6,
  blurb: 'Choose the sample, the split and the analysis so that a real effect is not missed.',
  templates: [
    { field: 'cs', title: 'Code review bot', people: 'developers', story: 'A company wants to know if an automatic review bot shortens the time developers need to close a ticket. The bot runs per person, so colleagues do not share it.', outcome: 'hours per ticket', sd: 8, dp: 1, treated: 60, control: 25, baseline: 'ticket time last quarter' },
    { field: 'cs', title: 'Password meter', people: 'new users', story: 'A web service tests whether a live password meter makes new users choose stronger passwords. Each visitor sees one version of the sign-up page.', outcome: 'strength score (0–100)', sd: 20, dp: 0, treated: 3, control: 2, baseline: 'strength of the first password typed' },
    { field: 'econ', title: 'Savings reminders', people: 'bank clients', story: 'A bank sends monthly text reminders to see if clients save more. Clients are assigned one by one, and the messages are private.', outcome: 'savings per month ($)', sd: 60, dp: 0, treated: 9, control: 5, baseline: 'savings in the previous year' },
    { field: 'econ', title: 'Job-search coaching', people: 'job seekers', story: 'An employment office offers personal coaching and asks if it raises earnings one year later. There are more applicants than places, so a lottery is fair.', outcome: 'monthly earnings ($)', sd: 400, dp: 0, treated: 220, control: 40, baseline: 'earnings before unemployment' },
    { field: 'ped', title: 'Spaced practice app', people: 'students', story: 'A university tests an app that spreads practice questions over several weeks. Students use it alone at home, so the groups do not mix.', outcome: 'exam points', sd: 15, dp: 1, treated: 18, control: 8, baseline: 'score on the entry test' },
    { field: 'ped', title: 'Audio feedback', people: 'online learners', story: 'Teachers in an online course want to know if spoken feedback helps learners revise essays better than written feedback. Every learner works alone.', outcome: 'essay score (0–50)', sd: 8, dp: 1, treated: 30, control: 14, baseline: 'score on the first draft' },
  ],

  build(t, r) {
    const d = t.d ?? r.step(0.2, 0.5, 0.05);
    const effect = +(d * t.sd).toFixed(t.dp);
    const corr = t.r ?? r.step(0.5, 0.7, 0.1), attrition = t.attrition ?? r.step(0.05, 0.2, 0.05);
    const s = { effect, sd: t.sd, r: corr, attrition, cost: { treated: t.treated, control: t.control, unit: '$' } };
    const need = (4 * t.sd ** 2 * (1 - corr ** 2) * zSum2(0.86)) / effect ** 2 / (1 - attrition);
    s.refN = ceilTo(need, 10);
    s.cost.budget = niceUp(1.12 * costOf('rct', s.cost, { n: s.refN, share: 50 }));
    const maxN = niceUp(s.refN * 3.5);
    return {
      ...s,
      title: t.title, field: t.field, story: t.story,
      question: `Does the treatment change ${t.outcome}?`,
      facts: [
        ['Smallest effect worth finding', `${effect} ${t.outcome}`],
        ['Standard deviation of the outcome', `${t.sd}`],
        ['Baseline measure', `${t.baseline}; correlation with the outcome ${corr}`],
        ['Expected dropout', pct(attrition)],
        ['Who takes part', 'Some people in the treatment group will not use the treatment'],
        ['Cost per person', `$${t.treated} treated, $${t.control} control`],
        ['Budget', `$${num(s.cost.budget)}`],
      ],
      params: [
        range('n', 'People recruited in total', 20, maxN, 10, 20, { unit: t.people }),
        range('share', 'Share assigned to treatment', 10, 90, 5, 20, { unit: '%' }),
        choice('alpha', 'Significance level', [['0.01', '1%'], ['0.05', '5%'], ['0.1', '10%'], ['0.2', '20%']]),
        choice('analysis', 'How will you estimate the effect?', [
          ['simple', 'Difference in means, no other variables'],
          ['adjust', 'Difference in means, adjusted for the baseline measure chosen in advance'],
          ['fish', 'Try several sets of controls and report the clearest result']]),
        choice('sample', 'Whom will you compare?', [
          ['astreated', 'People who used the treatment with people who did not'],
          ['perprotocol', 'Only people who followed their assignment'],
          ['itt', 'Everyone as assigned, whether or not they used the treatment']]),
      ],
      visual: { type: 'arms', people: t.people },
      help: 'Standard error = SD × √(1 − r²) × √(1/n₁ + 1/n₂), counting only people who stay; drop the r² part if you do not adjust. Power reaches 80% at a 5% level when the effect is about 2.8 standard errors.',
    };
  },

  evaluate(s, p) {
    const fatal = [], alpha = Number(p.alpha), pw = power(s.effect, seOf(s, p), alpha);
    const criteria = [
      powerCriterion(pw, 35, fatal),
      budgetCriterion('rct', s, p, 15, fatal),
      choiceCriterion('Who is compared', 20, {
        itt: [1, 'Comparing people as assigned keeps the groups that chance created.'],
        perprotocol: [0, 'Dropping people who did not follow their assignment breaks the random comparison.', true],
        astreated: [0, 'People decide for themselves whether to use the treatment, so this comparison is no longer random.', true],
      }, p.sample, fatal),
      choiceCriterion('Estimation', 15, {
        adjust: [1, 'A baseline measure chosen in advance makes the estimate more precise.'],
        simple: [0.5, 'This is unbiased, but it ignores a baseline measure that would make the estimate more precise.'],
        fish: [0, 'Choosing controls by their results produces false findings.', true],
      }, p.analysis, fatal),
      choiceCriterion('Significance level', 15, {
        0.05: [1, '5% is the usual level in all three fields.'],
        0.01: [0.6, '1% is stricter than most fields ask for and needs a larger sample.'],
        0.1: [0.3, '10% doubles the usual risk of a false finding.'],
        0.2: [0, 'With 20%, one in five studies of a useless treatment would look like a success.', true],
      }, p.alpha, fatal),
    ];
    const max = s.params[0].max;
    return verdict(criteria, fatal, {
      title: 'Power by sample size, with your other choices', x: 'People recruited', y: 'Power', target: 0.8, percent: true,
      points: curve((n) => power(s.effect, seOf(s, p, n), alpha), 20, max), mine: [p.n, pw],
    });
  },

  reference: (s) => ({ n: s.refN, share: 50, alpha: '0.05', analysis: 'adjust', sample: 'itt' }),
};
