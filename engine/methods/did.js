import { range, choice, verdict, choiceCriterion, crit } from '../common.js';

const WHY = {
  good: 'This group moved in step with the treated group before the change, and nothing else happened to it.',
  trend: 'This group was already moving in a different direction before the change, so the gap would have changed anyway.',
  shock: 'Something else happened to this group after the change, so it no longer shows what would have happened without it.',
  spill: 'The change also reaches this group, so it is partly treated.',
};

export default {
  id: 'did',
  title: 'Difference-in-differences',
  week: 7,
  blurb: 'Pick a comparison group and a time window that show what would have happened anyway.',
  // shock: an event in one comparison group; spill: how the change leaks into another
  templates: [
    { field: 'cs', title: 'Mandatory code review', unit: 'month', units: 'repositories', treated: 'Payments division', outcome: 'bugs per 1,000 lines', base: 14, scale: 1, story: 'One division of a software company makes code review mandatory. Other divisions do not.', names: ['Search division', 'Maps division', 'Mail division', 'Ads division'], shock: 'moved to a new programming language two months after the change', spill: 'shares most of its repositories with the treated division', breakText: 'the company changed how it counts bugs', other: 'the treated division also got a new test server' },
    { field: 'cs', title: 'Dark mode by default', unit: 'week', units: 'users', treated: 'Android app', outcome: 'minutes of use per day', base: 32, scale: 1.6, story: 'A messaging service switches its Android app to dark mode by default and wants to know if people use it longer.', names: ['iPhone app', 'Web version', 'Desktop app', 'Tablet app'], shock: 'was offline for several days two weeks after the change', spill: 'copies the settings of the Android app for people who use both', breakText: 'the service changed how it measures active minutes', other: 'the Android app also got a new home screen' },
    { field: 'econ', title: 'Sugar tax', unit: 'quarter', units: 'shops', treated: 'Rivertown', outcome: 'litres of soda sold per person', base: 22, scale: 1.2, story: 'The city of Rivertown taxes sugary drinks. Researchers have sales data from shops in five cities.', names: ['Lakeside', 'Hillford', 'Eastport', 'Marston'], shock: 'lost its largest supermarket chain two quarters after the tax', spill: 'lies next to Rivertown, and many Rivertown residents now shop there', breakText: 'the shops changed their scanner system', other: 'Rivertown also banned soda in schools' },
    { field: 'econ', title: 'Free public transport', unit: 'quarter', units: 'districts', treated: 'North region', outcome: 'employment rate (%)', base: 58, scale: 0.9, story: 'The North region makes buses free. Economists ask whether more people find work.', names: ['South region', 'West region', 'Coast region', 'Central region'], shock: 'saw a large factory close two quarters after the change', spill: 'is served by the same bus company, which made its buses free too on shared lines', breakText: 'the statistics office changed the definition of employment', other: 'the North region also raised its minimum wage' },
    { field: 'ped', title: 'Phone-free schools', unit: 'term', units: 'schools', treated: 'Oak district', outcome: 'average test score', base: 64, scale: 1.1, story: 'Schools in the Oak district ban phones during lessons. Other districts keep their old rules.', names: ['Elm district', 'Pine district', 'Birch district', 'Maple district'], shock: 'replaced its mathematics textbook two terms after the ban', spill: 'shares many teachers with Oak, and they enforce the ban there too', breakText: 'the national test was redesigned', other: 'the Oak district also hired reading tutors' },
    { field: 'ped', title: 'Later school start', unit: 'term', units: 'schools', treated: 'Northside schools', outcome: 'attendance rate (%)', base: 88, scale: 0.8, story: 'Northside schools move the first lesson from 8:00 to 9:00. The education office wants to know if attendance improves.', names: ['Southside schools', 'Harbour schools', 'Valley schools', 'Park schools'], shock: 'was hit by a long bus strike two terms after the change', spill: 'lets pupils attend first lessons at Northside under a shared timetable', breakText: 'the office began to count late arrivals as absent', other: 'Northside also started to serve free breakfast' },
  ],

  build(t, r) {
    const brk = r.int(6, 9), lag = r.int(1, 2), other = lag + r.int(3, 4);
    const back = 12, k = t.scale;
    const common = []; let level = 0;
    for (let i = 0; i < back; i++) { level += k * (0.25 + 0.55 * r.normal()); common.push(level); }
    const drift = r.pick([-1, 1]) * k * r.step(0.45, 0.65, 0.05);
    const kinds = r.shuffle(['good', 'trend', 'shock', 'spill']);
    const groups = kinds.map((kind, i) => ({ kind, value: 'ABCD'[i], name: t.names[i], offset: k * r.pick([-1, 1]) * r.step(2.5, 5, 0.5) * (i % 2 ? 1 : 0.6) }));
    // Pre-period values for t = -12 … -1. Before the break the measurement sits at another level.
    const jump = r.pick([-1, 1]) * k * 3.5;
    const line = (offset, dr) => common.map((c, i) => {
      const time = i - back;
      return +(t.base + offset + c + dr * (i - back + 1) + (time < -brk ? jump : 0) + 0.22 * k * r.normal()).toFixed(2);
    });
    const series = [{ value: 'treated', name: t.treated, data: line(0, 0) },
      ...groups.map((g) => ({ value: g.value, name: g.name, data: line(g.offset, g.kind === 'trend' ? drift : 0) }))];
    const of = (kind) => groups.find((g) => g.kind === kind).name;
    const us = `${t.unit}s`;
    return {
      groups, brk, lag, other, unit: t.unit,
      title: t.title, field: t.field, story: t.story,
      question: `Did the change affect ${t.outcome} in: ${t.treated}?`,
      facts: [
        ['The data', `Several ${t.units} in each group, measured every ${t.unit}`],
        [of('shock'), `This group ${t.shock}.`],
        [of('spill'), `This group ${t.spill}.`],
        [`${brk} ${us} before the change`, `In all groups, ${t.breakText}.`],
        ['Speed of the effect', `The change needs about ${lag} ${lag > 1 ? us : t.unit} to show any effect.`],
        [`From ${t.unit} ${other + 1} after the change`, `From then on, ${t.other}.`],
      ],
      params: [
        choice('group', 'Which comparison group?', groups.map((g) => [g.value, g.name])),
        range('pre', `${t.unit[0].toUpperCase() + t.unit.slice(1)}s before the change`, 1, back, 1, 1, { unit: us }),
        range('post', `${t.unit[0].toUpperCase() + t.unit.slice(1)}s after the change`, 1, 10, 1, 1, { unit: us }),
        choice('check', 'How will you check your assumption?', [
          ['none', 'No check: the method takes care of it'],
          ['level', 'Test that both groups have the same average before the change'],
          ['trend', 'Plot both groups and test for different trends before the change']]),
        choice('se', 'How will you compute standard errors?', [
          ['plain', `Treat every ${t.unit} of every unit as independent`],
          ['cluster', `Cluster by ${t.units}, because each is measured many times`]]),
      ],
      visual: { type: 'series', unit: t.unit, outcome: t.outcome, series, back },
      help: 'The method assumes that, without the change, both groups would have moved in parallel. The levels may differ. Use enough earlier periods to see a trend, but do not cross a change in measurement. Stop before another reform mixes in.',
    };
  },

  evaluate(s, p) {
    const fatal = [], g = s.groups.find((x) => x.value === p.group), u = s.unit;
    if (g.kind !== 'good') fatal.push(WHY[g.kind]);
    if (p.post <= s.lag) fatal.push('You stop measuring before the change can show any effect.');
    if (p.post > s.other) fatal.push('Your window mixes the change with the second reform.');
    const pre = p.pre > s.brk ? [0.2, 'Your window crosses the change in measurement, so old and new values are not comparable.']
      : p.pre >= 4 ? [1, `${p.pre} ${u}s are enough to compare the trends.`]
        : [p.pre === 3 ? 0.6 : 0.1, `With ${p.pre} earlier ${u}${p.pre > 1 ? 's' : ''} you can hardly judge whether the trends are parallel.`];
    const post = p.post > s.other ? [0.2, 'Your window includes the second reform, so you cannot separate the two effects.']
      : p.post > s.lag ? [1, 'The window is long enough for the effect to appear and ends before the second reform.']
        : [0, 'The window closes before the effect can appear.'];
    const criteria = [
      crit('Comparison group', 30, g.kind === 'good' ? 1 : 0, WHY[g.kind]),
      crit('Window before the change', 25, ...pre),
      crit('Window after the change', 15, ...post),
      choiceCriterion('Check of the assumption', 15, {
        trend: [1, 'Parallel movement before the change supports the key assumption, although it cannot prove it.'],
        level: [0.2, 'The groups may have different levels. What matters is whether they move in parallel.'],
        none: [0, 'The method rests on parallel trends. Without a check, readers have no reason to believe it.'],
      }, p.check, fatal),
      choiceCriterion('Standard errors', 15, {
        cluster: [1, 'Repeated measurements of one unit resemble each other, and clustering accounts for that.'],
        plain: [0, 'Repeated measurements of one unit are not independent, so these standard errors are too small.'],
      }, p.se, fatal),
    ];
    return verdict(criteria, fatal);
  },

  reference: (s) => ({ group: s.groups.find((g) => g.kind === 'good').value, pre: Math.min(6, s.brk), post: s.other, check: 'trend', se: 'cluster' }),
};
