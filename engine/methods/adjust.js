import { choice, multi, verdict, crit, choiceCriterion } from '../common.js';

const EDGES = {
  confounder: (v) => [[v, 'X'], [v, 'Y']],
  mediator: (v) => [['X', v], [v, 'Y']],
  collider: (v) => [['X', v], ['Y', v]],
  cause: (v) => [[v, 'X']],
  predictor: (v) => [[v, 'Y']],
};

export default {
  id: 'adjust',
  title: 'Observational study with controls',
  week: 5,
  blurb: 'Read a causal diagram and decide what to control for.',
  templates: [
    { field: 'cs', title: 'Typed languages and bugs', x: 'Typed language', y: 'Bugs', story: 'Researchers compare projects written in typed and untyped languages.', confounder: ['Team experience', 'Project size', 'Project age'], mediator: 'Errors caught by the compiler', collider: 'Project gets attention on social media', cause: 'Company style guide', predictor: 'Number of users who report bugs' },
    { field: 'cs', title: 'Remote work and output', x: 'Remote work', y: 'Merged changes', story: 'A company compares developers who work from home with those who work in the office.', confounder: ['Seniority', 'Type of project', 'Having children'], mediator: 'Hours without interruption', collider: 'Chosen for a success story in the newsletter', cause: 'Distance to the office', predictor: 'Speed of the test server' },
    { field: 'econ', title: 'Export and productivity', x: 'Firm exports', y: 'Productivity', story: 'Economists compare firms that export with firms that sell only at home.', confounder: ['Firm size', 'Industry', 'Education of the manager'], mediator: 'Contact with foreign technology', collider: 'Firm wins a business award', cause: 'Distance to a port', predictor: 'Local electricity failures' },
    { field: 'econ', title: 'Health insurance and doctor visits', x: 'Insurance', y: 'Doctor visits', story: 'A ministry compares adults with and without private health insurance.', confounder: ['Income', 'Age', 'Earlier illness'], mediator: 'Price paid per visit', collider: 'Takes part in a patient panel', cause: 'Employer offers insurance', predictor: 'Distance to the nearest doctor' },
    { field: 'ped', title: 'Tutoring and grades', x: 'Tutoring', y: 'Final grade', story: 'A school compares pupils who take private tutoring with pupils who do not.', confounder: ['Family income', 'Earlier grades', 'Motivation'], mediator: 'Hours of practice', collider: 'Invited to the school prize evening', cause: 'Tutoring centre near home', predictor: 'Sleep before the exam' },
    { field: 'ped', title: 'Online courses and passing', x: 'Online course', y: 'Passing the exam', story: 'A university compares students who took a course online with students who came to class.', confounder: ['Paid work', 'Earlier grades', 'Age'], mediator: 'Watching lectures again', collider: 'Fills in the course evaluation', cause: 'Long trip to campus', predictor: 'Quality of the exam room' },
  ],

  build(t, r) {
    const conf = t.all ? t.confounder : r.shuffle(t.confounder).slice(0, r.int(2, 3));
    const extra = t.all ? ['cause', 'predictor'] : r.pick([['cause'], ['predictor'], ['cause', 'predictor']]);
    const vars = [...conf.map((name) => ({ role: 'confounder', name })), { role: 'mediator', name: t.mediator }, { role: 'collider', name: t.collider },
      ...extra.map((role) => ({ role, name: t[role] }))].map((v, i) => ({ ...v, id: `v${i}` }));
    const edges = [['X', 'Y'], ...vars.flatMap((v) => EDGES[v.role](v.id))];
    const ids = r.shuffle(vars.map((_, i) => i)).map((i) => vars[i]);
    // Neutral ids: renumber after shuffling so that the id says nothing about the role.
    const map = new Map(ids.map((v, i) => [v.id, `n${i + 1}`]));
    const list = ids.map((v) => ({ id: map.get(v.id), role: v.role, name: v.name }));
    return {
      list,
      title: t.title, field: t.field, story: t.story,
      question: `What is the total effect of “${t.x}” on “${t.y}”?`,
      facts: [
        ['The diagram', 'An arrow means that one thing directly causes the other. Experts agree on these arrows.'],
        ['The data', 'All variables in the diagram are measured, and the sample is large.'],
        ['The goal', 'The total effect, including everything the treatment sets in motion.'],
      ],
      params: [
        multi('controls', 'Which variables will you control for?', list.map((v) => ({ value: v.id, label: v.name }))),
        choice('sensitivity', 'What will you do about causes you did not think of?', [
          ['ignore', 'Nothing: the regression controls for everything important'],
          ['more', 'Add every variable in the data set, to be safe'],
          ['bound', 'Report how strong a hidden confounder must be to change the conclusion']]),
        choice('wording', 'How will you report the result?', [
          ['cause', '“We prove that the treatment causes the outcome”'],
          ['assume', '“If our diagram is right, the effect is about …”'],
          ['none', '“The two are correlated, and nothing more can be said”']]),
      ],
      visual: { type: 'dag', x: t.x, y: t.y, nodes: list.map(({ id, name }) => ({ id, name })), edges: edges.map((e) => e.map((v) => map.get(v) ?? v)) },
      help: 'Close every back-door path: a path that enters the treatment through an arrow pointing at it. Do not control for anything that the treatment causes.',
    };
  },

  evaluate(s, p) {
    const fatal = [], on = (v) => p.controls.includes(v.id), of = (role) => s.list.filter((v) => v.role === role);
    const conf = of('confounder'), missed = conf.filter((v) => !on(v));
    const med = of('mediator').some(on), col = of('collider').some(on), cause = of('cause').some(on);
    if (missed.length) fatal.push(`${missed.length === 1 ? 'One common cause' : `${missed.length} common causes`} of treatment and outcome still mixed into the comparison.`);
    if (med) fatal.push('You control for a step between treatment and outcome, which hides part of the effect.');
    if (col) fatal.push('You control for something that both treatment and outcome cause. This creates a false link.');
    const criteria = [
      crit('Common causes', 40, 1 - missed.length / conf.length, missed.length ? `You closed ${conf.length - missed.length} of ${conf.length} back-door paths.` : 'Every back-door path is closed.'),
      crit('Steps on the causal path', 15, med ? 0 : 1, med ? 'A variable on the path from treatment to outcome is in your list.' : 'The path from treatment to outcome stays open.'),
      crit('Common effects', 15, col ? 0 : 1, col ? 'A common effect of treatment and outcome is in your list.' : 'You left out common effects of treatment and outcome.'),
      ...(of('cause').length ? [crit('Causes of the treatment only', 5, cause ? 0 : 1, cause ? 'A variable that affects only the treatment adds noise and can increase hidden bias.' : 'You left out the variable that affects only the treatment.')] : []),
      choiceCriterion('Hidden causes', 15, {
        bound: [1, 'A sensitivity analysis shows readers how fragile the result is.'],
        ignore: [0, 'No observational study can be sure that it measured everything important.'],
        more: [0, 'More controls are not safer. Some of them open false links.'],
      }, p.sensitivity, fatal),
      choiceCriterion('Wording', 10, {
        assume: [1, 'The claim is clear and names the assumption behind it.'],
        cause: [0, 'An observational study depends on its assumptions and cannot prove a cause.'],
        none: [0.3, 'This is too modest. With a defended diagram you can say more.'],
      }, p.wording, fatal),
    ];
    return verdict(criteria, fatal);
  },

  reference: (s) => ({ controls: s.list.filter((v) => v.role === 'confounder' || v.role === 'predictor').map((v) => v.id), sensitivity: 'bound', wording: 'assume' }),
};
