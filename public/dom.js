const make = (ns) => (tag, props = {}, ...kids) => {
  const el = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (!ns && k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
};
/** h('p', {className: 'x'}, 'text') creates an element. Text is never read as HTML. */
export const h = make(null);
export const g = make('http://www.w3.org/2000/svg');
export const num = (x, d = 2) => Number(x).toLocaleString('en-US', { maximumFractionDigits: d });
