// Cost arithmetic, shared by the browser (live read-out) and the server (grading).
// `c` holds the published prices of one study; `p` holds the student's parameters.
export function costOf(method, c, p) {
  const n = (k) => Number(p[k]) || 0;
  switch (method) {
    case 'rct': {
      const treated = Math.round((n('n') * n('share')) / 100);
      return treated * c.treated + (n('n') - treated) * c.control;
    }
    case 'cluster': return 2 * n('k') * (c.cluster + n('m') * c.person);
    case 'iv': return n('n') * c.record;
    case 'survey': return n('invites') * (c.invite + n('reminders') * c.reminder);
    case 'qual': {
      const total = n('perGroup') * c.groups;
      return total * c.interview + Math.max(0, n('coders') - 1) * (n('double') / 100) * total * c.recode;
    }
    default: return 0;
  }
}
