// Spoken answers to questions in the program mode: the prompt, and the clean-up of what the model wrote.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chatMessages, spokenAnswer, CHAT_EXAMPLES, CHAT_FALLBACK, CHAT_SYSTEM } from '../src/chat.js';
import { TESTS } from '../src/sentences.js';

const LANGS = ['fr', 'en', 'de', 'it'];

test('the prompt is a system message, the examples as pairs, then the question, in the four languages', () => {
  for (const lang of LANGS) {
    const m = chatMessages(lang, 'Quel est ton plat préféré ?');
    assert.equal(m[0].role, 'system');
    assert.equal(m[0].content, CHAT_SYSTEM[lang]);
    assert.equal(m.length, 2 + 2 * CHAT_EXAMPLES[lang].length);
    assert.deepEqual(m.slice(1, -1).map((x) => x.role), CHAT_EXAMPLES[lang].flatMap(() => ['user', 'assistant']));
    assert.deepEqual(m.at(-1), { role: 'user', content: 'Quel est ton plat préféré ?' });
  }
});

test('no example question is one of the nine test sentences (the test must not be learnt)', () => {
  for (const lang of LANGS) {
    const tests = TESTS[lang].map((t) => t.text.toLowerCase());
    for (const [q] of CHAT_EXAMPLES[lang]) assert.ok(!tests.includes(q.toLowerCase()), `${lang}: ${q}`);
  }
});

test('every example answer and stock sentence is itself speakable as it is', () => {
  for (const lang of LANGS) {
    for (const [, a] of CHAT_EXAMPLES[lang]) assert.deepEqual(spokenAnswer(a, lang), { text: a.replace(/\s+([!?])/g, '$1'), fallback: false }, a);   // (a French " !" loses its space)
    assert.equal(spokenAnswer(CHAT_FALLBACK[lang], lang).fallback, false, lang);
  }
});

test('markdown, emoji and quotes marks are removed, two sentences at most', () => {
  assert.equal(spokenAnswer('**Je suis Thymio** 🤖, un petit robot ! J\'aime rouler. Et toi ? Tu veux jouer ?', 'fr').text, "Je suis Thymio, un petit robot! J'aime rouler.");
  assert.equal(spokenAnswer('# Hello\n- I am Thymio.\n- I like to drive.', 'en').text, 'Hello I am Thymio. I like to drive.');
  assert.equal(spokenAnswer('Ich heisse Thymio', 'de').text, 'Ich heisse Thymio.');
  assert.equal(spokenAnswer('<think>hmm</think>Mi chiamo Thymio!', 'it').text, 'Mi chiamo Thymio!');
});

test('a long answer is cut at the end of a sentence or word, under 180 characters', () => {
  const long = 'Je suis un robot. ' + 'Je roule vite et je tourne partout dans la classe avec mes amis les enfants '.repeat(6);
  const t = spokenAnswer(long, 'fr').text;
  assert.ok(t.length <= 181, `${t.length}`);
  assert.ok(/[.!?]$/.test(t));
  const noStop = spokenAnswer('un deux trois quatre cinq six sept huit neuf dix '.repeat(8), 'fr').text;
  assert.ok(noStop.length <= 181 && /[.!?]$/.test(noStop));
});

test('code, or nothing, is never spoken: the stock sentence is used instead', () => {
  for (const raw of ['```python\nforward(10)\n```', 'forward(10)', 'leds(16, 0, 0)\nwait(2)', 'while True:\n    wait(1)', 'import time', '', '   ', '🤖🤖', '# nothing to do', '...']) {
    const a = spokenAnswer(raw, 'fr');
    assert.deepEqual(a, { text: CHAT_FALLBACK.fr, fallback: true }, JSON.stringify(raw));
  }
  assert.equal(spokenAnswer('Je suis Thymio (le robot).', 'fr').fallback, false);                // a bracket with a space before it is a sentence
});
