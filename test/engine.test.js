import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCase, buildRandom, publicView, grade, reference, CASES, METHOD_IDS, FIELD_IDS } from '../engine/index.js';
import { normCdf, normInv, power, rng } from '../engine/stats.js';

const SEEDS = 150;
function* studies() {
  for (const c of CASES) yield [`case ${c.id}`, buildCase(c.id)];
  for (const m of METHOD_IDS) for (const f of FIELD_IDS) for (let i = 0; i < SEEDS; i++) yield [`${m}/${f}/${i}`, buildRandom(m, f, i * 7919 + 13)];
}

test('statistics match known values', () => {
  assert.ok(Math.abs(normCdf(1.96) - 0.975) < 1e-4);
  assert.ok(Math.abs(normInv(0.975) - 1.95996) < 1e-3);
  // Cohen: d = 0.5 with 64 per group has about 80% power
  assert.ok(Math.abs(power(0.5, Math.sqrt(2 / 64)) - 0.807) < 0.01);
});

test('every study has an accepted reference design', () => {
  for (const [name, s] of studies()) {
    const { result } = grade(s, reference(s));
    assert.ok(result.score >= 90 && !result.fatal.length, `${name}: ${JSON.stringify(result)} ${JSON.stringify(reference(s))}`);
  }
});

test('extreme slider positions are rejected even when every choice is right', () => {
  for (const [name, s] of studies()) {
    const sliders = s.params.filter((p) => p.type === 'range');
    if (!sliders.length) continue;
    for (const edge of ['min', 'max']) {
      const p = { ...reference(s), ...Object.fromEntries(sliders.map((d) => [d.id, d[edge]])) };
      assert.ok(grade(s, p).result.score < 70, `${name} accepts every slider at ${edge}: ${JSON.stringify(grade(s, p).result)}`);
    }
  }
});

test('random clicking is rarely accepted', () => {
  const r = rng(5), hits = {}, tries = 40;
  for (const m of METHOD_IDS) {
    hits[m] = 0;
    for (let i = 0; i < 100; i++) {
      const s = buildRandom(m, r.pick(FIELD_IDS), i);
      for (let j = 0; j < tries; j++) {
        const p = Object.fromEntries(s.params.map((d) => [d.id, d.type === 'range' ? Math.min(d.max, d.min + d.step * r.int(0, Math.round((d.max - d.min) / d.step)))
          : d.type === 'choice' ? r.pick(d.options).value : d.options.filter(() => r.next() < 0.5).map((o) => o.value)]));
        if (grade(s, p).result.score >= 70) hits[m]++;
      }
    }
    assert.ok(hits[m] / (100 * tries) < 0.05, `${m}: ${hits[m]} of ${100 * tries} random designs accepted`);
  }
});

test('the public view does not reveal answers', () => {
  const secrets = /"(kind|role|best|ref|refN|refInvites|perGroupRef|heap|fuzzy|brk|lag|lists|prevalence|hole)":/;
  for (const [name, s] of studies()) assert.doesNotMatch(JSON.stringify(publicView(s)), secrets, name);
});

test('studies are reproducible, and texts have no missing values', () => {
  assert.deepEqual(buildRandom('rd', 'cs', 42), buildRandom('rd', 'cs', 42));
  for (const [name, s] of studies()) assert.doesNotMatch(JSON.stringify([publicView(s), grade(s, reference(s))]), /undefined|NaN|Infinity|null,null/, name);
});

test('invalid input is refused', () => {
  const s = buildCase('assistant'), good = reference(s);
  for (const bad of [null, {}, { ...good, n: 1e9 }, { ...good, n: '200' }, { ...good, n: NaN }, { ...good, alpha: '0.07' }, { ...good, alpha: 'constructor' }]) assert.throws(() => grade(s, bad));
});
