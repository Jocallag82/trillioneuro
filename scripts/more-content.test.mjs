// Independent re-check of the December 2026 starter activities (content-more.js):
// every answer is re-derived here from the activity's own id or visual, or from a
// separate table, never from the builder's code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITIES } from '../redteddytutor/learn/js/content.js';
import { validateLibrary } from '../redteddytutor/learn/js/engine.js';

const more = ACTIVITIES.filter((a) => a.id.startsWith('more-'));
const group = (p) => more.filter((a) => a.id.startsWith(p));
const step = (a) => a.steps[0];
const labelOf = (s, id) => s.options.find((o) => o.id === id)?.label;

test('the extra activities are valid and numerous', () => {
  assert.deepEqual(validateLibrary(ACTIVITIES), []);
  assert.ok(more.length >= 150, `only ${more.length} extra activities`);
  assert.equal(new Set(ACTIVITIES.map((a) => a.id)).size, ACTIVITIES.length);
});

test('no question offers the same option twice, and exactly one option is right', () => {
  for (const a of more) {
    const s = step(a);
    const labels = s.options.map((o) => String(o.label).toLowerCase());
    assert.equal(new Set(labels).size, labels.length, `${a.id}: repeated option`);
    assert.equal(s.options.filter((o) => o.id === s.answer).length, 1, `${a.id}: answer not unique`);
    assert.ok(s.options.length >= 3, `${a.id}: needs at least three options`);
  }
});

test('counting: the answer is the number of dots shown', () => {
  const dots = group('more-count-dots-');
  assert.equal(dots.length, 10);
  for (const a of dots) assert.equal(step(a).answer, String(step(a).visual.count), a.id);
});

test('numbers: the named number is the answer, and "after" is one more', () => {
  for (const a of group('more-find-number-')) assert.equal(step(a).answer, a.id.split('-').pop(), a.id);
  const after = group('more-number-after-');
  assert.equal(after.length, 9);
  for (const a of after) {
    const from = Number(step(a).visual.items[0].text);
    assert.equal(step(a).answer, String(from + 1), a.id);
    assert.ok(step(a).options.every((o) => Number(o.id) >= 1 && Number(o.id) <= 10), a.id);
  }
});

test('colours: the answer is the colour named in the prompt', () => {
  const cols = group('more-colour-');
  assert.equal(cols.length, 11);
  for (const a of cols) {
    const name = a.id.replace('more-colour-', '');
    assert.equal(step(a).answer, name);
    assert.ok(step(a).prompt.includes(name));
    assert.equal(labelOf(step(a), name), name);
  }
});

test('shapes: sides are right and the named shape is offered', () => {
  const sides = { triangle: 3, square: 4, rectangle: 4 };
  for (const a of group('more-sides-')) assert.equal(step(a).answer, String(sides[a.id.replace('more-sides-', '')]), a.id);
  for (const a of group('more-find-shape-')) assert.equal(step(a).answer, a.id.replace('more-find-shape-', ''), a.id);
});

test('letters: all 26, found and matched, against the alphabet', () => {
  const find = group('more-letter-find-'); const pair = group('more-letter-pair-');
  assert.equal(find.length, 26); assert.equal(pair.length, 26);
  for (const a of find) {
    const L = a.id.split('-').pop();
    assert.equal(step(a).answer, L);
    assert.ok(step(a).prompt.endsWith(`${L.toUpperCase()}?`), a.id);
    assert.equal(labelOf(step(a), L), L.toUpperCase());
  }
  for (const a of pair) {
    const l = a.id.split('-').pop();
    assert.equal(step(a).visual.text, l.toUpperCase());
    assert.equal(step(a).answer, l);
    assert.equal(labelOf(step(a), l), l);
  }
});

test('first sounds: the word really starts with the answer, and no sound-alike is offered', () => {
  const alike = { c: 'kq', k: 'cq', s: 'c', j: 'g', g: 'j', f: 'v', v: 'f', b: 'p', p: 'b', d: 't', t: 'd', m: 'n', n: 'm' };
  const items = group('more-first-sound-');
  assert.equal(items.length, 22);
  for (const a of items) {
    const w = a.id.replace('more-first-sound-', '');
    const s = step(a);
    assert.equal(s.answer, w[0], a.id);
    assert.equal(s.listen, true);
    for (const o of s.options) if (o.id !== s.answer) assert.ok(!(alike[w[0]] || '').includes(o.id), `${a.id}: ${o.id} sounds like ${w[0]}`);
  }
});

test('rhymes: the answer shares its family and no other option does', () => {
  const FAMILIES = [['cat', 'hat', 'mat'], ['dog', 'log', 'frog'], ['bee', 'tree', 'key'], ['car', 'star', 'jar'], ['fox', 'box', 'socks'],
    ['mouse', 'house'], ['boat', 'coat', 'goat'], ['ring', 'king', 'wing'], ['hen', 'pen', 'ten'], ['bear', 'chair', 'stair'],
    ['bug', 'rug', 'hug'], ['sun', 'bun', 'run'], ['moon', 'spoon'], ['cake', 'lake', 'snake'], ['fish', 'dish', 'wish']];
  const items = group('more-rhyme-');
  assert.equal(items.length, FAMILIES.length);
  for (const a of items) {
    const target = a.id.replace('more-rhyme-', '');
    const fam = FAMILIES.find((f) => f.includes(target));
    const s = step(a);
    assert.ok(fam.includes(s.answer) && s.answer !== target, a.id);
    for (const o of s.options) if (o.id !== s.answer) assert.ok(!fam.includes(o.id), `${a.id}: ${o.id} rhymes too`);
  }
});

test('patterns: the answer continues the repeat of the shown tiles', () => {
  const items = group('more-pattern-');
  assert.equal(items.length, 11);
  for (const a of items) {
    const s = step(a);
    const seq = s.visual.items;
    const gap = seq.indexOf(null);
    assert.equal(gap, seq.length - 1, `${a.id}: gap should be last`);
    const period = a.id.split('-').pop().length;
    const key = (v) => JSON.stringify(v);
    for (let i = 0; i + period < gap; i++) assert.equal(key(seq[i]), key(seq[i + period]), `${a.id}: not periodic`);
    const expected = seq[gap - period];
    const opt = s.options.find((o) => o.id === s.answer);
    assert.equal(key(opt.visual), key(expected), `${a.id}: wrong next item`);
  }
});

test('odd one out: three share a group, one does not', () => {
  const GROUPS = {
    fruit: ['apple', 'banana', 'grapes', 'pear', 'orange'], animal: ['dog', 'cat', 'horse', 'duck', 'frog'], vehicle: ['car', 'bus', 'train', 'bike', 'boat'],
    clothes: ['hat', 'sock', 'coat', 'shoe', 'scarf'], colour: ['red', 'blue', 'green', 'pink', 'yellow'], toy: ['ball', 'doll', 'kite', 'robot', 'drum'],
    body: ['hand', 'foot', 'nose', 'knee', 'elbow'],
  };
  const of = (w) => Object.keys(GROUPS).filter((g) => GROUPS[g].includes(w));
  for (const a of group('more-odd-one-out-')) {
    const s = step(a);
    const words = s.options.map((o) => o.id);
    const odd = s.answer;
    const rest = words.filter((w) => w !== odd);
    const shared = of(rest[0]).filter((g) => rest.every((w) => of(w).includes(g)));
    assert.equal(shared.length, 1, `${a.id}: the other three must share exactly one group`);
    assert.ok(!of(odd).includes(shared[0]), `${a.id}: the odd one is in the group`);
  }
});

test('order: the next item really is next', () => {
  const NEXT = { 'monday, tuesday': 'wednesday', 'a, b': 'c', '1, 2, 3': '4', '7, 8, 9': '10', '5, 4, 3': '2', 'friday, saturday': 'sunday' };
  for (const a of group('more-order-')) {
    const line = Object.keys(NEXT).find((k) => step(a).prompt.toLowerCase().includes(k));
    assert.ok(line, a.id);
    assert.equal(step(a).answer, NEXT[line], a.id);
  }
});
