import { choice, verdict, crit } from '../common.js';

/** design: [name, key assumption, most useful check] */
const DESIGNS = {
  rct: ['Randomized experiment, person by person', 'Chance alone decides who is treated, and treated people do not affect the others', 'Compare the groups at the start, and compare dropout in both groups'],
  cluster: ['Randomized experiment with whole groups', 'Chance decides which groups are treated, and the treatment stays inside each group', 'Report how similar people in one group are, and look for contact between groups'],
  did: ['Difference-in-differences', 'Without the change, both groups would have moved in parallel', 'Plot both groups over several periods before the change'],
  rd: ['Regression discontinuity', 'People just above and just below the cutoff are alike, because nobody controls their exact score', 'Look for a jump in the number of cases at the cutoff'],
  iv: ['Instrumental variables', 'Something close to random changes the treatment and reaches the outcome in no other way', 'Show that the instrument clearly moves the treatment, and argue that it has no other route'],
  survey: ['Survey with a random sample', 'Everyone has a known chance to be asked, and those who answer resemble those who do not', 'Compare people who answered with the full list'],
  adjust: ['Observational comparison with controls', 'All common causes of treatment and outcome are measured', 'Test how strong a hidden common cause must be to change the result'],
  qual: ['Interview study', 'The people you choose can describe the full range of experiences', 'Check that the last interviews add no new themes'],
};
const WHY = {
  rct: 'You control who is treated, and people do not affect each other.',
  cluster: 'You control who is treated, but people within a group affect each other.',
  did: 'One group changed at a known time, and you can follow similar groups before and after.',
  rd: 'A score with a cutoff decides who is treated.',
  iv: 'People choose for themselves, but something close to random pushed some of them.',
  survey: 'The question asks how common something is in a population, not why.',
  adjust: 'Nothing random happened, but the important common causes were measured.',
  qual: 'The question asks how people experience something, and there is no theory to test yet.',
};

export default {
  id: 'choose',
  title: 'Choose the method',
  week: 11,
  blurb: 'Match a question to a design, its key assumption and its most useful check.',
  templates: [
    { field: 'cs', title: 'A new search page', best: 'rct', story: 'You run a web shop and can show a new search page to any visitor you like. Visitors do not know each other. You want to know if the page leads to more sales.' },
    { field: 'cs', title: 'Chat rules for teams', best: 'cluster', story: 'A company lets you introduce “no chat before noon” in some teams. Everyone in a team uses the same chat channel. You want to know if focus improves.' },
    { field: 'cs', title: 'Outage at one provider', best: 'did', story: 'One cloud provider changed its prices in March. Others did not. You have monthly data on how much customers of every provider used, for three years.' },
    { field: 'cs', title: 'Free tier', best: 'rd', story: 'A code host gives free servers to projects with at least 500 stars. You have the exact star count of every project and its later activity.' },
    { field: 'cs', title: 'Use of password managers', best: 'survey', story: 'A university wants to know what share of its 9,000 employees uses a password manager. It has a complete staff list.' },
    { field: 'cs', title: 'Burnout in open source', best: 'qual', story: 'Some volunteers suddenly stop working on open-source projects. Nobody has studied how they reach that decision, and you want to understand it.' },
    { field: 'econ', title: 'Cash transfers', best: 'rct', story: 'A charity has money for 500 of 1,200 poor families, who live far apart across the country. It agrees to draw lots. Does the money improve children’s health?' },
    { field: 'econ', title: 'Minimum wage in one state', best: 'did', story: 'One state raises its minimum wage and a neighbouring state does not. You have data on restaurants in both states for several years before and after.' },
    { field: 'econ', title: 'Tax audits', best: 'rd', story: 'The tax office audits every firm whose risk score is 70 or higher. You see the scores of all firms and the tax they pay next year.' },
    { field: 'econ', title: 'Military service and income', best: 'iv', story: 'Some men volunteer for the army and some avoid it. In certain years a lottery number made some men much more likely to serve. You have their later income.' },
    { field: 'econ', title: 'Working from home and pay', best: 'adjust', story: 'You have a rich survey with job, education, age, region, sector and earlier pay. No law or lottery changed who works from home. Is remote work linked to pay growth?' },
    { field: 'econ', title: 'Trust in banks', best: 'survey', story: 'A central bank wants to know what share of adults trusts commercial banks, with separate figures for each region. It can use the population register.' },
    { field: 'ped', title: 'Group work in class', best: 'cluster', story: 'Forty schools agree to test a new form of group work. The teacher uses it with the whole class. You may decide which classes start this year.' },
    { field: 'ped', title: 'Scholarship and study time', best: 'rd', story: 'Students with at least 80 points on an entrance exam receive a scholarship. You have the exam points of everyone and their later study time.' },
    { field: 'ped', title: 'Charter school places', best: 'iv', story: 'A popular school draws lots among applicants. Some winners go elsewhere, and some losers get in later. You want to know what attending the school does to test scores.' },
    { field: 'ped', title: 'Books at home', best: 'adjust', story: 'You have data on pupils’ reading, books at home, parents’ education, income and language. Nothing random changed the number of books. How much do books matter?' },
    { field: 'ped', title: 'First weeks at university', best: 'qual', story: 'Students who are the first in their family to study often feel lost. You want to learn how they describe their first weeks, in their own words.' },
    { field: 'ped', title: 'Language app', best: 'rct', story: 'An online language school can give a new pronunciation exercise to any learner. Learners study alone. Does the exercise improve their pronunciation?' },
  ],

  build(t, r) {
    const keys = Object.keys(DESIGNS);
    const opts = (i) => r.shuffle(keys).map((k) => ({ k, text: DESIGNS[k][i] }));
    // Option values are positions, so they do not reveal which answers belong together.
    const lists = [0, 1, 2].map(opts);
    const asParam = (id, label, list) => choice(id, label, list.map((o, i) => [`o${i + 1}`, o.text]));
    return {
      best: t.best, lists,
      title: t.title, field: t.field, story: t.story,
      question: 'Which design fits this question and this situation best?',
      facts: [],
      params: [asParam('design', 'Design', lists[0]), asParam('assumption', 'Key assumption of your design', lists[1]), asParam('check', 'Most useful check', lists[2])],
      visual: { type: 'questions' },
      help: 'Ask three things. Does the question ask how many, why, or how people experience it? Can you decide who is treated? If not, did a rule, a date or a lottery decide for you?',
    };
  },

  evaluate(s, p) {
    const fatal = [], key = (i, v) => s.lists[i][Number(v.slice(1)) - 1].k;
    const [d, a, c] = [key(0, p.design), key(1, p.assumption), key(2, p.check)];
    const usable = (s.best === 'cluster' && d === 'rct') || (['iv', 'rd', 'did', 'rct'].includes(s.best) && d === 'adjust') ? 0.3 : 0;
    if (d !== s.best) fatal.push(usable ? 'This design is possible, but the situation offers a stronger one.' : 'This design does not fit the question or the situation.');
    return verdict([
      crit('Design', 50, d === s.best ? 1 : usable, d === s.best ? WHY[s.best] : 'Read the situation again: who or what decides about the treatment, and is there a treatment at all?'),
      crit('Key assumption', 30, a === s.best ? 1 : 0, a === s.best ? 'This is the assumption that the design depends on.' : a === d ? 'This assumption belongs to your design, but the design does not fit.' : 'This assumption belongs to a different design.'),
      crit('Check', 20, c === s.best ? 1 : 0, c === s.best ? 'This check tests the weakest point of the design.' : c === d ? 'This check belongs to your design, but the design does not fit.' : 'This check belongs to a different design.'),
    ], fatal);
  },

  reference: (s) => Object.fromEntries(['design', 'assumption', 'check'].map((id, i) => [id, `o${s.lists[i].findIndex((o) => o.k === s.best) + 1}`])),
};
