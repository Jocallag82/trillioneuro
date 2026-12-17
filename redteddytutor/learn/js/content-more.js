// More starter activities for ages 2-7 (December 2026). Every question below is
// built from authored word lists and tables with fixed answers: nothing is chosen
// at random, and scripts/learn.test.mjs validates every activity and
// scripts/more-content.test.mjs re-checks the answers against the tables here
// (letters against the alphabet, sounds against the words, rhymes against the
// rhyme families, patterns against their rule, odd-one-out against the groups).
import { SKILLS } from './curriculum/framework.js';

const num = (n) => ({ id: String(n), label: String(n) });
const word = (label) => ({ id: label.toLowerCase(), label });
const swatch = (id, label, hex) => ({ id, label, visual: { kind: 'swatch', label, hex } });
const shape = (id, label) => ({ id, label, visual: { kind: 'shape', shape: id } });
const domainOf = (skill) => SKILLS[skill].domain;
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// A fixed, deterministic way to move a list around so options are not always in the
// same place, without any randomness.
const spin = (list, n) => { const k = n % list.length; return [...list.slice(k), ...list.slice(0, k)]; };

const make = (a) => ({ ...a, domain: domainOf(a.skill) });

export const MORE = [];
const add = (a) => MORE.push(make(a));

// ---- Counting: every number of dots from 1 to 10 -------------------------------
const NEAR = (n) => [n - 1, n, n + 1, n + 2].filter((x) => x >= 1 && x <= 12);
for (let n = 1; n <= 10; n++) {
  const small = n <= 5;
  const opts = NEAR(n).slice(0, 4);
  while (opts.length < 3) opts.push(opts[opts.length - 1] + 1);
  add({
    id: `more-count-dots-${n}`, title: `Count ${n === 1 ? 'one dot' : `${NUMBER_WORDS[n]} dots`}`, band: n <= 3 ? '2-3' : small ? '3-5' : '5-7',
    level: n <= 3 ? 1 : n <= 6 ? 2 : 3, skill: small ? 'count-to-5' : 'count-to-10',
    instruction: 'Touch each dot as you count it. Then choose the number.',
    steps: [{
      prompt: 'How many dots are there?', visual: { kind: 'dots', count: n },
      options: spin(opts, n).map(num), answer: String(n),
      hints: [`Touch each dot once and count out loud: ${Array.from({ length: Math.min(n, 4) }, (_, i) => NUMBER_WORDS[i + 1]).join(', ')}${n > 4 ? '…' : ''}.`, 'Count again slowly. The last number you say is how many there are.'],
    }],
  });
}

// ---- Numbers: find a number, and what comes next -------------------------------
for (let n = 1; n <= 10; n++) {
  const others = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((x) => x !== n);
  const picks = [others[(n * 3) % others.length], others[(n * 3 + 4) % others.length]];
  add({
    id: `more-find-number-${n}`, title: `Find the number ${n}`, band: n <= 3 ? '2-3' : '3-5', level: n <= 5 ? 1 : 2, skill: 'number-names',
    instruction: 'Look at each number. Touch the one that is named.',
    steps: [{
      prompt: `Which one is the number ${NUMBER_WORDS[n]}?`, options: spin([n, ...picks], n).map(num), answer: String(n),
      hints: [`The number ${NUMBER_WORDS[n]} is written ${n}. Count ${n === 1 ? 'one finger' : `${NUMBER_WORDS[n]} fingers`} if it helps.`, `Say the numbers in order up to ${NUMBER_WORDS[n]}, then look for it.`],
    }],
  });
}
for (let n = 1; n <= 9; n++) {
  const wrong = [n - 1, n + 2, n + 3, n - 2].filter((x) => x >= 1 && x <= 10 && x !== n + 1).slice(0, 2);
  add({
    id: `more-number-after-${n}`, title: `What comes after ${n}?`, band: '3-5', level: n <= 4 ? 2 : 3, skill: 'number-names',
    instruction: 'Count up in order. What comes next?',
    steps: [{
      prompt: `Which number comes right after ${NUMBER_WORDS[n]}?`, visual: { kind: 'sequence', items: [{ kind: 'text', text: String(n) }, null] },
      options: spin([n + 1, wrong[0], wrong[1]], n).map(num), answer: String(n + 1),
      hints: [`Count up: ${Array.from({ length: Math.min(n, 3) }, (_, i) => NUMBER_WORDS[n - Math.min(n, 3) + i + 1]).join(', ')}, and then…?`, `After ${NUMBER_WORDS[n]} you say ${NUMBER_WORDS[n + 1]}.`],
    }],
  });
}

// ---- Colours --------------------------------------------------------------------
const COLOURS = [
  ['red', '#e52521'], ['blue', '#1e6fd9'], ['yellow', '#ffd500'], ['green', '#2ba84a'], ['orange', '#ff8c1a'],
  ['purple', '#7b3fb5'], ['pink', '#ff7eb6'], ['brown', '#8b5a2b'], ['black', '#1d1a1a'], ['white', '#ffffff'], ['grey', '#8a8f98'],
];
COLOURS.forEach(([name, hex], i) => {
  const others = COLOURS.filter(([n]) => n !== name && !(n === 'white' && name === 'grey') && !(n === 'grey' && name === 'white'));
  const a = others[(i * 2) % others.length]; const b = others[(i * 2 + 5) % others.length];
  add({
    id: `more-colour-${name}`, title: `Find ${name}`, band: i < 5 ? '2-3' : '3-5', level: i < 5 ? 1 : 2, skill: 'colours',
    instruction: 'Look at the colours. Touch the one that is named.',
    steps: [{
      prompt: `Which one is ${name}?`, options: spin([...new Map([[name, hex], a, b]).entries()].map(([n, h]) => swatch(n, n, h)), i),
      answer: name,
      hints: [`Look around you. Can you find something ${name}?`, `${cap(name)} is the colour of ${{ red: 'a ripe tomato', blue: 'a clear sky', yellow: 'a banana', green: 'fresh grass', orange: 'an orange', purple: 'a plum', pink: 'candy floss', brown: 'chocolate', black: 'a night sky', white: 'snow', grey: 'a rain cloud' }[name]}.`],
    }],
  });
});

// ---- Shapes ---------------------------------------------------------------------
const SHAPE_SIDES = { triangle: 3, square: 4, rectangle: 4 };
const SHAPE_LIST = ['circle', 'square', 'triangle', 'rectangle'];
SHAPE_LIST.forEach((s, i) => {
  const others = SHAPE_LIST.filter((x) => x !== s);
  add({
    id: `more-find-shape-${s}`, title: `Find the ${s}`, band: i < 2 ? '2-3' : '3-5', level: i < 2 ? 1 : 2, skill: 'shapes',
    instruction: 'Look carefully at the shapes. Touch the one that is named.',
    steps: [{
      prompt: `Which shape is the ${s}?`, options: spin([s, others[i % 3], others[(i + 1) % 3]], i + 1).map((x) => shape(x, x)), answer: s,
      hints: [{ circle: 'A circle is round with no corners.', square: 'A square has four equal sides.', triangle: 'A triangle has three sides and three corners.', rectangle: 'A rectangle has four sides. Two are long and two are short.' }[s], 'Trace the edge of each shape with your finger.'],
    }],
  });
});
for (const [s, sides] of Object.entries(SHAPE_SIDES)) {
  add({
    id: `more-sides-${s}`, title: `Sides of a ${s}`, band: '5-7', level: 3, skill: 'shapes',
    instruction: 'Count the straight sides.',
    steps: [{
      prompt: `How many sides does a ${s} have?`, visual: { kind: 'shape', shape: s },
      options: spin([sides, sides === 3 ? 4 : 3, sides === 3 ? 5 : 6].map(num), sides), answer: String(sides),
      hints: ['Put a finger on one corner and slide along the side to the next corner. Count each side.', 'Count every straight edge once.'],
    }],
  });
}

// ---- Letters: find it, match it ---------------------------------------------------
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const LOOKALIKES = ['EF', 'MNW', 'OQCG', 'PRB', 'ILT', 'UV', 'DO', 'KXY', 'HN', 'AV', 'ZS', 'JU'];
const confusable = (a, b) => LOOKALIKES.some((g) => g.includes(a) && g.includes(b));
const away = (letter, n) => {
  const pool = ALPHABET.filter((x) => x !== letter && !confusable(letter, x));
  return [pool[(n * 7) % pool.length], pool[(n * 7 + 9) % pool.length]];
};
ALPHABET.forEach((L, i) => {
  let [x, y] = away(L, i + 1);
  if (x === y) y = ALPHABET.filter((z) => z !== L && z !== x && !confusable(L, z))[0];
  add({
    id: `more-letter-find-${L.toLowerCase()}`, title: `Find the letter ${L}`, band: i < 10 ? '3-5' : '5-7', level: i < 10 ? 1 : 2, skill: 'letters',
    instruction: 'Look at each letter. Touch the one that is named.',
    steps: [{
      prompt: `Which one is the letter ${L}?`, options: spin([L, x, y], i + 2).map(word), answer: L.toLowerCase(),
      hints: [`Say the name of each letter. The one you want is called ${L}.`, `${L} is the letter at place number ${i + 1} in the alphabet.`],
    }],
  });
  const lower = L.toLowerCase();
  let [p, q] = away(L, i + 3).map((z) => z.toLowerCase());
  if (p === q) q = ALPHABET.map((z) => z.toLowerCase()).filter((z) => z !== lower && z !== p)[2];
  add({
    id: `more-letter-pair-${lower}`, title: `Match ${L} and ${lower}`, band: '5-7', level: i < 13 ? 2 : 3, skill: 'letters',
    instruction: 'Each big letter has a small partner. Find the partner.',
    steps: [{
      prompt: `Which small letter goes with the big letter ${L}?`, visual: { kind: 'text', text: L },
      options: spin([lower, p, q], i).map(word), answer: lower,
      hints: [`The small partner of ${L} is the same letter, written smaller.`, `Say its name: ${L}. Which small letter has the same name?`],
    }],
  });
});

// ---- First sounds: hear the word, find its letter -----------------------------------
// [word, first letter, a sound-alike letter that must NOT be offered as a distractor]
const FIRST_SOUNDS = [
  ['ball', 'b'], ['dog', 'd'], ['fish', 'f'], ['hat', 'h'], ['jam', 'j'], ['leg', 'l'], ['moon', 'm'], ['net', 'n'], ['pig', 'p'],
  ['rat', 'r'], ['sun', 's'], ['tin', 't'], ['van', 'v'], ['web', 'w'], ['zip', 'z'], ['apple', 'a'], ['egg', 'e'], ['ink', 'i'],
  ['orange', 'o'], ['umbrella', 'u'], ['cat', 'c'], ['kite', 'k'],
];
const SOUND_ALIKE = { c: ['k', 'q'], k: ['c', 'q'], s: ['c'], j: ['g'], g: ['j'], f: ['v'], v: ['f'], b: ['p'], p: ['b'], d: ['t'], t: ['d'], m: ['n'], n: ['m'] };
FIRST_SOUNDS.forEach(([w, l], i) => {
  const banned = new Set([l, ...(SOUND_ALIKE[l] || [])]);
  const pool = 'abcdefghijklmnoprstvwz'.split('').filter((x) => !banned.has(x));
  const x = pool[(i * 5 + 2) % pool.length];
  const y = pool[(i * 5 + 11) % pool.length] === x ? pool[(i * 5 + 12) % pool.length] : pool[(i * 5 + 11) % pool.length];
  add({
    id: `more-first-sound-${w}`, title: `First sound: ${w}`, band: i < 12 ? '3-5' : '5-7', level: i < 12 ? 2 : 3, skill: 'letter-sounds',
    instruction: 'Press play and listen. Then choose the letter.',
    steps: [{
      kind: 'choice', listen: true, prompt: `Which letter does the word ${w} start with?`,
      options: spin([l, x, y], i + 1).map((z) => word(z.toUpperCase())), answer: l,
      hints: [`Say ${w} slowly and stretch the very first sound.`, `The first sound in ${w} is the sound the letter ${l.toUpperCase()} makes.`],
    }],
  });
});

// ---- Rhymes: every family is fixed; distractors come from other families -------------
const RHYMES = [
  ['cat', 'hat', 'mat'], ['dog', 'log', 'frog'], ['bee', 'tree', 'key'], ['car', 'star', 'jar'], ['fox', 'box', 'socks'],
  ['mouse', 'house'], ['boat', 'coat', 'goat'], ['ring', 'king', 'wing'], ['hen', 'pen', 'ten'], ['bear', 'chair', 'stair'],
  ['bug', 'rug', 'hug'], ['sun', 'bun', 'run'], ['moon', 'spoon'], ['cake', 'lake', 'snake'], ['fish', 'dish', 'wish'],
];
RHYMES.forEach((family, i) => {
  const [target, partner] = family;
  const outsiders = RHYMES.filter((f) => f !== family).map((f) => f[0]);
  const x = outsiders[(i * 3 + 1) % outsiders.length]; let y = outsiders[(i * 3 + 7) % outsiders.length];
  if (y === x) y = outsiders[(i * 3 + 8) % outsiders.length];
  add({
    id: `more-rhyme-${target}`, title: `Which rhymes with ${target}?`, band: i < 8 ? '3-5' : '5-7', level: i < 8 ? 2 : 3, skill: 'letter-sounds',
    instruction: 'Press play and listen. Find the word that sounds like the first one.',
    steps: [{
      kind: 'choice', listen: true, prompt: `Which word rhymes with ${target}?`,
      options: spin([partner, x, y], i + 1).map(word), answer: partner,
      hints: [`Rhyming words end with the same sound. ${target} ends like ${partner}.`, `Say ${target}, then say each choice. Which one ends the same way?`],
    }],
  });
});

// ---- Patterns: the rule is written next to the pattern, and the answer is the rule's next item ----
const TILE = {
  red: { kind: 'swatch', label: 'red', hex: '#e52521' }, blue: { kind: 'swatch', label: 'blue', hex: '#1e6fd9' },
  yellow: { kind: 'swatch', label: 'yellow', hex: '#ffd500' }, green: { kind: 'swatch', label: 'green', hex: '#2ba84a' },
  circle: { kind: 'shape', shape: 'circle' }, square: { kind: 'shape', shape: 'square' }, triangle: { kind: 'shape', shape: 'triangle' },
};
const PATTERNS = [
  ['AB', ['red', 'blue']], ['AB', ['circle', 'square']], ['AB', ['yellow', 'green']], ['AB', ['triangle', 'circle']],
  ['ABB', ['red', 'blue']], ['ABB', ['square', 'circle']], ['AAB', ['green', 'yellow']], ['AAB', ['triangle', 'square']],
  ['ABC', ['red', 'yellow', 'blue']], ['ABC', ['circle', 'square', 'triangle']], ['ABC', ['green', 'red', 'yellow']],
];
PATTERNS.forEach(([rule, kit], i) => {
  const len = rule.length;
  const seq = Array.from({ length: len * 2 + 1 }, (_, k) => kit['ABC'.indexOf(rule[k % len])]);
  const answer = seq[seq.length - 1];
  const shown = seq.slice(0, -1).map((k) => TILE[k]);
  const pool = Object.keys(TILE).filter((k) => (kit[0] in { red: 1, blue: 1, yellow: 1, green: 1 }) === (k in { red: 1, blue: 1, yellow: 1, green: 1 }));
  const wrong = [...new Set([...kit.filter((k) => k !== answer), ...pool.filter((k) => k !== answer)])].slice(0, 2);
  const label = (k) => ({ id: k, label: k, visual: TILE[k] });
  add({
    id: `more-pattern-${i + 1}-${rule.toLowerCase()}`, title: `Pattern puzzle ${i + 1}`, band: rule === 'AB' ? '3-5' : '5-7', level: rule === 'AB' ? 1 : rule === 'ABC' ? 3 : 2, skill: 'patterns',
    instruction: 'Look at how the pattern repeats. What comes next?',
    steps: [{
      prompt: 'What comes next in the pattern?', visual: { kind: 'sequence', items: [...shown, null].slice(-6) },
      options: spin([answer, ...wrong], i).map(label), answer,
      hints: ['Say the pattern out loud from the start, then keep going.', `The pattern repeats every ${len} steps. Find where it starts again.`],
    }],
  });
});

// ---- Sorting: which one does not belong? (each group is a fixed, checked category) ----------
const GROUPS = {
  fruit: ['apple', 'banana', 'grapes', 'pear', 'orange'], animal: ['dog', 'cat', 'horse', 'duck', 'frog'],
  vehicle: ['car', 'bus', 'train', 'bike', 'boat'], clothes: ['hat', 'sock', 'coat', 'shoe', 'scarf'],
  colour: ['red', 'blue', 'green', 'pink', 'yellow'], toy: ['ball', 'doll', 'kite', 'robot', 'drum'],
  body: ['hand', 'foot', 'nose', 'knee', 'elbow'],
};
const ODD = [['fruit', 'vehicle'], ['animal', 'fruit'], ['vehicle', 'animal'], ['clothes', 'toy'], ['colour', 'body'], ['toy', 'clothes'],
  ['body', 'vehicle'], ['fruit', 'clothes'], ['animal', 'toy'], ['vehicle', 'colour']];
ODD.forEach(([main, odd], i) => {
  const three = spin(GROUPS[main], i).slice(0, 3);
  const out = GROUPS[odd][i % GROUPS[odd].length];
  add({
    id: `more-odd-one-out-${i + 1}`, title: `Odd one out ${i + 1}`, band: i < 5 ? '3-5' : '5-7', level: i < 5 ? 2 : 3, skill: 'sorting',
    instruction: 'Three of these belong together. Find the one that does not.',
    steps: [{
      prompt: 'Which one does not belong with the others?', options: spin([...three, out], i + 1).map((w) => word(cap(w))), answer: out,
      hints: [`Three of these are ${{ fruit: 'fruits', animal: 'animals', vehicle: 'vehicles', clothes: 'clothes', colour: 'colours', toy: 'toys', body: 'parts of the body' }[main]}.`, 'Say what each one is. Which one is a different kind of thing?'],
    }],
  });
});

// ---- Sequencing: order in everyday things (fixed orders everyone agrees on) -----------------
const ORDERS = [
  ['days', 'Monday, Tuesday, ?', 'Which day comes next?', ['Wednesday', 'Friday', 'Sunday'], 'Wednesday', 'Monday, Tuesday, Wednesday: say the days of the week in order.'],
  ['letters', 'A, B, ?', 'Which letter comes next?', ['C', 'E', 'D'], 'C', 'Sing the alphabet: A, B, C.'],
  ['count', '1, 2, 3, ?', 'Which number comes next?', ['4', '6', '5'], '4', 'Count: one, two, three, four.'],
  ['ten', '7, 8, 9, ?', 'Which number comes next?', ['10', '11', '8'], '10', 'After nine comes ten.'],
  ['back', '5, 4, 3, ?', 'Counting back: which number comes next?', ['2', '6', '1'], '2', 'Counting back goes down by one each time: five, four, three, two.'],
  ['weekend', 'Friday, Saturday, ?', 'Which day comes next?', ['Sunday', 'Monday', 'Thursday'], 'Sunday', 'The days go Friday, Saturday, Sunday.'],
];
ORDERS.forEach(([key, line, prompt, opts, ans, hint], i) => {
  add({
    id: `more-order-${key}`, title: `What comes next? ${i + 1}`, band: i < 3 ? '3-5' : '5-7', level: i < 3 ? 2 : 3, skill: 'sequencing',
    instruction: 'Say the list out loud and think about what comes next.',
    steps: [{
      prompt: `${line.replace('?', '…')}  ${prompt}`, options: spin(opts, i).map(word), answer: ans.toLowerCase(),
      hints: [hint, 'Start at the beginning and say each one in order until you reach the gap.'],
    }],
  });
});
