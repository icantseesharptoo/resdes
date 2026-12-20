import { niceUp, pct, num } from '../stats.js';
import { range, choice, verdict, budgetCriterion, choiceCriterion, crit, curve } from '../common.js';
import { costOf } from '../../public/shared/cost.js';

const heard = (s, n) => 1 - (1 - s.prevalence) ** n;

export default {
  id: 'qual',
  title: 'Interview study',
  week: 9,
  blurb: 'Choose whom to interview, how many people, and how to code what they say.',
  templates: [
    { field: 'cs', title: 'Why developers skip tests', people: 'developers', groups: ['Start-ups', 'Banks', 'Game studios'], story: 'You want to understand why developers release code without tests. Reasons are likely to differ between kinds of companies.', fans: 'Speakers at a testing conference' },
    { field: 'cs', title: 'Living with AI assistants', people: 'programmers', groups: ['Students', 'Junior developers', 'Senior developers', 'Team leads'], story: 'You want to learn how programmers decide when to trust an AI assistant. Experience probably matters.', fans: 'Members of an AI tools fan forum' },
    { field: 'econ', title: 'Why firms stay informal', people: 'shop owners', groups: ['Market stalls', 'Home businesses', 'Street food'], story: 'Many small firms never register with the tax office. You want to hear the owners’ reasons.', fans: 'Owners who complained to a newspaper' },
    { field: 'econ', title: 'Moving for work', people: 'workers', groups: ['Seasonal workers', 'Permanent movers', 'People who came back', 'People who stayed'], story: 'You study how families decide whether one member should work abroad.', fans: 'Writers of a travel blog' },
    { field: 'ped', title: 'Leaving the teaching job', people: 'teachers', groups: ['Primary', 'Secondary', 'Vocational'], story: 'Many teachers leave in their first five years. You want to understand how the decision grows.', fans: 'Active members of a protest group' },
    { field: 'ped', title: 'Silent students', people: 'students', groups: ['First year', 'Final year', 'International students'], story: 'Some students never speak in seminars. You want to know what holds them back.', fans: 'Members of the debating club' },
  ],

  build(t, r) {
    const prevalence = t.prevalence ?? r.step(0.15, 0.3, 0.05), target = 0.9;
    const perGroup = Math.ceil(Math.log(1 - target) / Math.log(1 - prevalence));
    const cost = { interview: r.int(6, 9), recode: r.int(2, 3), groups: t.groups.length, unit: 'hours' };
    cost.budget = niceUp(1.12 * costOf('qual', cost, { perGroup, coders: 2, double: 20 }));
    return {
      prevalence, target, perGroup, cost,
      title: t.title, field: t.field, story: t.story,
      question: `How do ${t.people} explain it in their own words?`,
      facts: [
        ['Groups to understand', t.groups.join(', ')],
        ['Rare but important themes', `raised by about ${pct(prevalence)} of people in a group`],
        ['Goal', `a ${pct(target)} chance to hear each such theme at least once in every group`],
        ['Work per interview', `${cost.interview} hours (talk, transcript, first coding)`],
        ['Work per transcript coded again', `${cost.recode} hours for each extra coder`],
        ['Time available', `${num(cost.budget)} hours`],
      ],
      params: [
        choice('strategy', 'Whom will you interview?', [
          ['near', `${t.people[0].toUpperCase() + t.people.slice(1)} you already know`],
          ['fans', t.fans],
          ['random', 'A random draw from one long list, whatever the groups turn out to be'],
          ['purpose', 'People chosen on purpose from every group, with different backgrounds']]),
        range('perGroup', 'Interviews per group', 1, 40, 1, 1, { unit: 'interviews' }),
        range('coders', 'People who code the transcripts', 1, 4, 1, 1, { unit: 'coders' }),
        range('double', 'Share of transcripts coded by everyone', 0, 100, 10, 0, { unit: '%' }),
        choice('stop', 'When will you stop?', [
          ['confirm', 'As soon as the interviews confirm your idea'],
          ['bored', 'When the interviews start to feel repetitive'],
          ['saturation', 'After the planned number, if the last interviews in each group add no new theme']]),
      ],
      visual: { type: 'groups', groups: t.groups },
      help: 'If a share p of people would raise a theme, the chance to hear it at least once in n interviews is 1 − (1 − p)ⁿ. Extra coders cost time only for the transcripts they read.',
    };
  },

  evaluate(s, p) {
    const fatal = [], c = heard(s, p.perGroup);
    if (c < 0.65) fatal.push(`With ${p.perGroup} interviews per group, you have only a ${pct(c)} chance to hear a rare theme.`);
    const coding = p.coders < 2 ? [0, 'One person alone decides what every quote means. Nobody can check the codes.']
      : p.double < 10 ? [0.2, 'You have several coders, but they do not read the same transcripts, so you cannot compare them.']
        : [1, 'Two or more people code the same transcripts, so you can measure and discuss agreement.'];
    const criteria = [
      choiceCriterion('Choice of people', 25, {
        purpose: [1, 'You hear every group and look for different experiences on purpose.'],
        random: [0.4, 'With so few interviews, chance can leave a group almost empty. Random sampling is made for estimating shares.'],
        near: [0, 'People you know resemble you and may tell you what you expect.', true],
        fans: [0, 'These people have one strong point of view. You would miss everyone else.', true],
      }, p.strategy, fatal),
      crit('Hearing rare themes', 30, c >= s.target - 0.005 ? 1 : (c - 0.5) / (s.target - 0.5), `The chance to hear a rare theme in each group is ${pct(c)}. The goal is ${pct(s.target)}.`),
      crit('Coding', 15, ...coding),
      choiceCriterion('Stopping rule', 15, {
        saturation: [1, 'The rule is set in advance and you check it in every group.'],
        bored: [0.3, 'A feeling is not a rule. Write down what counts as “nothing new”.'],
        confirm: [0, 'Stopping when you like the answer guarantees that you find what you expected.', true],
      }, p.stop, fatal),
      budgetCriterion('qual', s, p, 15, fatal),
    ];
    return verdict(criteria, fatal, {
      title: 'Chance to hear a rare theme, by interviews per group', x: 'Interviews per group', y: 'Chance', target: s.target, percent: true,
      points: curve((n) => heard(s, n), 1, 40, 39), mine: [p.perGroup, c],
    });
  },

  reference: (s) => ({ strategy: 'purpose', perGroup: s.perGroup, coders: 2, double: 20, stop: 'saturation' }),
};
