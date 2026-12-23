import test from 'node:test';
import assert from 'node:assert/strict';
import { partsOf, totalOf, powerOf, weightsOf, gflop } from '../src/work.js';
import { recent, createTrace } from '../src/trace.js';
import { STATIONS, OPS, stationOfSpan } from '../src/ops.js';

const span = (station, name, extra = {}) => ({ station, name, start: 1000, end: 2000, status: 'done', model: null, outputs: {}, ...extra });

test('the language model reads the prompt at once, then writes: two parts with very different power', () => {
  const s = span('brain', 'write', { model: 'Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC', outputs: { promptTokens: 1000, tokens: 10, ttftMs: 500 } });
  const [read, write] = partsOf(s);
  assert.equal(read.calc, 2 * 1.54e9 * 1000);
  assert.equal(write.calc, 2 * 1.54e9 * 10);
  assert.equal(read.to, 1500);
  assert.ok(powerOf(read) > 50 * powerOf(write));
  assert.equal(totalOf([read, write]), 2 * 1.54e9 * 1010);
});

test('a model that writes nothing still spent its time reading the prompt', () => {
  const parts = partsOf(span('brain', 'write', { model: 'Qwen2.5-Coder-1.5B-Instruct', outputs: { promptTokens: 1000, tokens: 0 } }));
  assert.equal(parts.length, 1);
  assert.equal(parts[0].to, 2000);
  assert.ok(powerOf(parts[0]) > 1e12);
});

test('every model has a figure; what has no neural network counts as nothing, what runs is not known yet', () => {
  assert.ok(totalOf(partsOf(span('ears', 'cut', { outputs: { seconds: 2 } }))) < 1e8);
  assert.ok(totalOf(partsOf(span('reader', 'read', { model: 'whisper-small', outputs: { text: 'Thymio, avance.' } }))) > 2e11);
  assert.ok(weightsOf(span('mouth', 'voice', { model: 'piper:fr_FR-siwis-low' })) > 1e6);
  assert.equal(partsOf(span('checker', 'check'))[0].calc, null);
  assert.equal(partsOf(span('brain', 'write', { model: 'unknown-model' }))[0].calc, undefined);
  assert.equal(partsOf(span('brain', 'write', { status: 'running', end: null }), 1500)[0].calc, undefined);
  assert.match(gflop(3.0492e12), /^3.?049 GFLOP$/);
});

test('every operation belongs to a block of the chain', () => {
  for (const key of Object.keys(OPS)) {
    const [station, name] = key.split('/');
    assert.ok(STATIONS.some((st) => st.spans.includes(key)), key);
    assert.ok(stationOfSpan({ station, name }).spans.includes(key), key);
    assert.ok(OPS[key][2], key);                                  // the name on its box
  }
});

test('noise never pushes an attempt out of the history', () => {
  const list = [...Array(40)].map((_, i) => ({ id: i, decision: { type: i < 3 ? 'command' : 'ignore' } })).reverse();     // newest first
  const kept = recent(list, { attempts: 20, others: 10 });
  assert.deepEqual(kept.filter((x) => x.decision.type === 'command').map((x) => x.id), [2, 1, 0]);
  assert.equal(kept.length, 13);
});

test('the sound processing without a network has its own small figure, far below the networks', () => {
  const capture = totalOf(partsOf(span('ears', 'capture', { outputs: { seconds: 2 } })));
  const mp3 = totalOf(partsOf(span('mouth', 'mp3', { outputs: { seconds: 2 } })));
  assert.ok(capture > 1e6 && capture < 1e8);
  assert.ok(mp3 > 1e6 && mp3 < 1e8);
});

test('a step that started by itself does not wait for Next', async () => {
  const trace = createTrace();
  let asked = 0;
  trace.setGate(async () => { asked++; });
  const s = trace.sentence('');
  await s.begin({ station: 'body', name: 'upload' });
  await s.begin({ station: 'body', name: 'run', follows: true });
  assert.equal(asked, 1);
});
