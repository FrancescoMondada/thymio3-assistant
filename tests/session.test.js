import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, followUp } from '../src/session.js';

test('a sentence that begins with the name is a command, without the name', () => {
  assert.deepEqual(decide('Thymio, avance de dix centimètres.'), { type: 'command', text: 'avance de dix centimètres.', heardName: 'Thymio' });
  assert.equal(decide('Salut Thymio, recule').text, 'recule');
  assert.equal(decide("Timio, comment tu t'appelles ?").type, 'command');
});

test('a question is a command too (the Brain will answer it)', () => {
  assert.equal(decide('Thymio, quel temps fait-il ?').text, 'quel temps fait-il ?');
});

test('the name alone gives nothing to do and nothing is kept for the next sentence', () => {
  for (const t of ['Thymio', 'Thymio ?', 'thymio...', 'Thymio !']) assert.deepEqual(decide(t), { type: 'name-only', text: '', heardName: decide(t).heardName }, t);
  // the sentence that follows, without the name, is ignored: there is no waiting window
  assert.equal(decide('Avance de dix centimètres').type, 'ignore');
});

test('anything without the name at the start is ignored, whatever it says', () => {
  for (const t of ['Allume tes LED en rouge', 'Avance, Thymio', 'Il est timide', "Merci d'avoir regardé cette vidéo", '', '   ', '...']) assert.equal(decide(t).type, 'ignore', JSON.stringify(t));
});

test('noise after the name (no letters) is not a command', () => {
  assert.equal(decide('Thymio, ...').type, 'name-only');
  assert.equal(decide('Thymio 123').type, 'name-only');
});

// ---- the pause after "Thymio" alone ----
const nameOnly = decide('Thymio.');
const plain = (t) => decide(t);

test('"Thymio" alone is kept for the next sentence', () => {
  const r = followUp(nameOnly, null, { start: 0, end: 1000 }, 3000);
  assert.equal(r.decision.type, 'name-only');
  assert.deepEqual(r.state, { endedAt: 1000 });
});

test('the sentence that follows within the pause is the order', () => {
  const r = followUp(plain('avance de dix centimètres'), { endedAt: 1000 }, { start: 3500, end: 5000 }, 3000);
  assert.equal(r.decision.type, 'command');
  assert.equal(r.decision.text, 'avance de dix centimètres');
  assert.equal(r.decision.joined, true);
  assert.equal(r.decision.gapMs, 2500);
  assert.equal(r.state, null);
});

test('a sentence after a longer pause is not an order, and nothing is kept', () => {
  const r = followUp(plain('avance de dix centimètres'), { endedAt: 1000 }, { start: 4500, end: 6000 }, 3000);
  assert.equal(r.decision.type, 'ignore');
  assert.equal(r.state, null);
});

test('the order is used once: the sentence after it is ignored again', () => {
  const first = followUp(plain('avance'), { endedAt: 0 }, { start: 1000, end: 2000 }, 3000);
  const second = followUp(plain('et recule'), first.state, { start: 2500, end: 3000 }, 3000);
  assert.equal(second.decision.type, 'ignore');
});

test('a sentence that has its own name is a normal command, and clears what was kept', () => {
  const r = followUp(decide('Thymio, recule'), { endedAt: 0 }, { start: 500, end: 1500 }, 3000);
  assert.equal(r.decision.type, 'command');
  assert.equal(r.decision.joined, undefined);
  assert.equal(r.state, null);
});

test('the name alone twice: the second one is the one that counts', () => {
  const r = followUp(nameOnly, { endedAt: 0 }, { start: 2000, end: 2500 }, 3000);
  assert.equal(r.decision.type, 'name-only');
  assert.deepEqual(r.state, { endedAt: 2500 });
});

test('noise without letters after the name is not an order', () => {
  const r = followUp(plain('...'), { endedAt: 0 }, { start: 500, end: 1000 }, 3000);
  assert.equal(r.decision.type, 'ignore');
});

test('without the pause allowed (0), nothing is kept: the old rule', () => {
  assert.equal(followUp(nameOnly, null, { start: 0, end: 1000 }, 0).state, null);
  assert.equal(followUp(plain('avance'), { endedAt: 0 }, { start: 500, end: 1000 }, 0).decision.type, 'ignore');
});
