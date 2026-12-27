import test from 'node:test';
import assert from 'node:assert/strict';
import { partsOf, totalOf, powerOf, weightsOf, amount, avoidingTime, AVOIDING_PER_SECOND, LLM, whisperCalculations } from '../src/work.js';
import { LLM_MODELS } from '../src/models.js';
import { recent, createTrace } from '../src/trace.js';
import { STATIONS, OPS, stationOfSpan } from '../src/ops.js';

const span = (station, name, extra = {}) => ({ station, name, start: 1000, end: 2000, status: 'done', model: null, outputs: {}, ...extra });

test('the language model reads the prompt at once, then writes: two parts with very different power', () => {
  const s = span('brain', 'write', { model: 'Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC', outputs: { promptTokens: 1000, tokens: 10, ttftMs: 500 } });
  const [read, write] = partsOf(s);
  // reading: the weights without the token table, for 1000 tokens, plus attention; writing: all the weights, for 10 tokens
  assert.equal(read.calc, 2 * ((1544e6 - 233e6) * 1000 + 1536 * 28 * 1000 * 1000));
  assert.equal(write.calc, 2 * (1544e6 * 10 + 2 * 1536 * 28 * (1000 * 10 + 50)));
  assert.equal(read.to, 1500);
  assert.ok(powerOf(read) > 50 * powerOf(write));
  assert.equal(totalOf([read, write]), read.calc + write.calc);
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
});

test('every language model offered has its figures', () => {
  for (const m of LLM_MODELS) assert.ok(Object.keys(LLM).some((name) => (m.model ?? m.repo).includes(name)), m.id);
});

test('the figures of the networks: the listening part of Whisper dominates, a voice costs a few billion per second of sound', () => {
  const total = (station, name, model, outputs) => totalOf(partsOf(span(station, name, { model, outputs })));
  const heard = total('reader', 'read', 'whisper-small', { text: 'Thymio, avance.' });
  assert.ok(heard > 370e9 && heard < 420e9, String(heard));                    // 30 s of listening whatever the sentence
  const narrow = total('mouth', 'voice', 'piper:fr_FR-siwis-low', { seconds: 1, rate: 16000 });
  const wide = total('mouth', 'voice', 'piper:fr_FR-siwis-medium', { seconds: 1, rate: 22050 });
  const mms = total('mouth', 'voice', 'mms:Xenova/mms-tts-fra', { seconds: 1, rate: 16000 });
  assert.ok(narrow > 2.5e9 && narrow < 3.5e9, String(narrow));
  assert.ok(wide > 4.5e9 && wide < 6e9, String(wide));
  assert.ok(mms > 35e9 && mms < 45e9, String(mms));
});

test('Whisper listens to 30 s whatever the segment: only the writing changes with what was said', () => {
  const short = whisperCalculations('whisper-small', 4), long = whisperCalculations('whisper-small', 40);
  assert.equal(short.listening, long.listening);
  assert.equal(long.writing, 10 * short.writing);
  assert.ok(long.writing < long.listening / 10);
  const total = (seconds) => totalOf(partsOf(span('reader', 'read', { model: 'whisper-small', inputs: { seconds }, outputs: { text: 'Thymio.' } })));
  assert.equal(total(2), total(10));
});

test('amounts are said with words, and as the time Thymio would need, avoiding obstacles', () => {
  assert.equal(amount(3.912e11), '390 milliards de calculs');
  assert.equal(amount(1.2e9), '1,2 milliard de calculs');
  assert.equal(amount(4.2e7), '42 millions de calculs');
  assert.equal(amount(5300), '5\u202f300 calculs'.replace('\u202f', (5300).toLocaleString('fr-CH').charAt(1)));
  assert.equal(AVOIDING_PER_SECOND, 400);
  assert.equal(avoidingTime(400 * 40), '40 secondes');
  assert.equal(avoidingTime(400 * 600), '10 minutes');
  assert.equal(avoidingTime(400 * 3 * 86400), '3 jours');
  assert.equal(avoidingTime(3.9e11), '31 ans');
  assert.equal(avoidingTime(1.28e16), '1 million d’années');
  assert.equal(avoidingTime(null), '—');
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
