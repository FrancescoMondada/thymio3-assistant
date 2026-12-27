import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import WORDS from '../src/words.js';
import { t, later, now, setUiLang, UI_LANGS } from '../src/i18n.js';
import { problemText } from '../src/problems.js';
import { checkCode, takeSays, MAX_CHARS, MAX_LINES, MAX_SAYS } from '../src/pyscript.js';
import { programFor } from '../src/chain.js';
import { amount, avoidingTime } from '../src/work.js';
import { size } from '../src/team.js';
import { TESTS } from '../src/sentences.js';
import { decide } from '../src/session.js';

const src = fileURLToPath(new URL('../src', import.meta.url));
const sources = (dir) => readdirSync(dir).flatMap((name) => {
  const path = `${dir}/${name}`;
  if (statSync(path).isDirectory()) return sources(path);
  return /\.(js|jsx)$/.test(name) && !['words.js', 'i18n.js'].includes(name) ? [[path.slice(src.length + 1), readFileSync(path, 'utf8')]] : [];
});
// every sentence written as t('…'), m('…') or later('…')
const used = new Map(sources(src).flatMap(([file, text]) => [...text.matchAll(/(?<![\w.])(?:t|m|later)\(\s*(?:'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)")/g)]
  .map((x) => [(x[1] ?? x[2]).replace(/\\(['"])/g, '$1'), file])));
const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();

test('every sentence of the interface has its three translations, with the same gaps and bold parts', () => {
  const rows = new Map(WORDS.map((row) => [row[0], row]));
  assert.equal(rows.size, WORDS.length, 'a French sentence is listed twice');
  assert.deepEqual([...used].filter(([french]) => !rows.has(french)), [], 'sentences without a translation');
  assert.deepEqual([...rows.keys()].filter((french) => !used.has(french)), [], 'translations that nothing uses any more');
  for (const [french, ...others] of WORDS) {
    assert.equal(others.length, 3, french);
    for (const other of others) {
      assert.ok(other.length > 0, french);
      assert.deepEqual(holes(other), holes(french), `${french} -> ${other}`);
      assert.equal(other.split('**').length, french.split('**').length, `${french} -> ${other}`);
    }
  }
});

test('no sentence escapes the dictionary by being written another way', () => {
  for (const [file, text] of sources(src)) {
    assert.doesNotMatch(text, /(?<![\w.])t\(\s*`/, `${file}: t() with a template string cannot be looked up`);
    assert.doesNotMatch(text, /(?<![\w.])t\(\s*[\w.\s!=<>&|]+\?\s*['"]/, `${file}: write t('…') in each branch, or m('…')`);
  }
});

test('the chosen language is used by the sentences and the amounts, French when nothing is chosen', () => {
  assert.equal(t('Langue'), 'Langue');
  try {
    for (const [lang, word, sum, time, bytes] of [
      ['en', 'Language', '390 billion calculations', '31 years', '1.5 GB'],
      ['de', 'Sprache', '390 Milliarden Berechnungen', '31 Jahre', '1.5 GB'],
      ['it', 'Lingua', '390 miliardi di calcoli', '31 anni', '1.5 GB'],
      ['fr', 'Langue', '390 milliards de calculs', '31 ans', '1,5 Go'],
    ]) {
      setUiLang(lang);
      assert.equal(t('Langue'), word);
      assert.equal(amount(3.912e11), sum);
      assert.equal(avoidingTime(3.9e11), time);
      assert.equal(size(1.5e9), bytes);
    }
    setUiLang('xx');
    assert.equal(t('Langue'), 'Langue');
  } finally { setUiLang('fr'); }
});

test('a message kept from before is said in the language of now', () => {
  const note = later('La phrase « d’accord » du robot n’a duré que {got} s au lieu de {expected} s environ : elle a sans doute été coupée.', { got: 0.5, expected: 2 });
  assert.match(now(note), /que 0,5 s au lieu de 2,0 s/);
  try {
    setUiLang('en');
    assert.match(now(note), /only 0\.5 s instead of about 2\.0 s/);
    assert.equal(now('NameError: x'), 'NameError: x');
    assert.equal(now(undefined), undefined);
  } finally { setUiLang('fr'); }
});

test('every reason for refusing a program is said in the language of the page', () => {
  const bad = [
    'x = """a"""', 'say_colour("a)', `wait(1)  \nx = "${'a'.repeat(41)}"`, 'forward(10a)', 'forward(10) é', `x = 1\n${'x = 1\n'.repeat(MAX_CHARS)}`, 'x = 1\n'.repeat(MAX_LINES + 1),
    '    forward(1)\nforward(1)', 'import os', '_x = 1', 'x = thymio.reset()', 'x = thymio.BEHAVIORS()', 'danger()', 'forward(1', 'if edge():\nforward(1)',
    'forward(1)\n    forward(1)', 'if edge():\n  forward(1)', 'if edge():\n        forward(1)', 'else:\n    forward(1)', 'while True:\n    x = 1',
  ];
  const problems = bad.flatMap((code) => checkCode(code).problems)
    .concat(takeSays('say(x)').problems, takeSays('say("a" + "b")').problems, takeSays('say("a")\n'.repeat(MAX_SAYS + 1)).problems, programFor('sees("marron")', 'x').problems);
  assert.ok(problems.length > 20);
  try {
    setUiLang('de');
    for (const p of problems) {
      const said = problemText(p);
      assert.notEqual(said.replace(/^Zeile \d+: /, ''), p.replace(/^line \d+: /, ''), `not translated: ${p}`);
      assert.doesNotMatch(said, /\{\w+\}/, said);
    }
  } finally { setUiLang('fr'); }
});

test('the test sentences of each language are recognised after the name', () => {
  for (const lang of UI_LANGS) for (const x of TESTS[lang]) assert.equal(decide(`Thymio, ${x.text}`).type, 'command', `${lang}: ${x.text}`);
});
