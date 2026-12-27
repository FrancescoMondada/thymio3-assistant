import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyCount, addSentence, addPrepared, totals, silenceSeconds, ticking, CALCULATIONS_PER_FRAME } from '../src/counter.js';

const span = (station, name, outputs, model = null) => ({ station, name, status: 'done', start: 0, end: 1000, outputs, model });
const sentence = (type) => ({ decision: { type }, spans: [span('ears', 'capture', { seconds: 2 }), span('ears', 'cut', { seconds: 2 }, 'silero'), span('reader', 'read', { text: 'Thymio' }, 'whisper-small')] });
const second = 31.25;                                          // frames in one second

test('silence alone is listening, counted piece by piece', () => {
  const t = totals({ ...emptyCount(), frames: 3600 * second });
  assert.equal(t.total, t.listening);
  assert.equal(t.seconds, 3600);
  assert.ok(t.total > 200e9 && t.total < 220e9, String(t.total));       // about 210 billion for an hour
});

test('three kinds: listening, wrong detections, useful; the listening of a sentence is not counted twice', () => {
  const frames = 60 * second;
  let count = addSentence({ ...emptyCount(), frames }, sentence('command'));
  const one = totals(count);
  assert.ok(one.useful > 380e9);
  assert.equal(one.listening, frames * CALCULATIONS_PER_FRAME);
  assert.equal(one.wrong, 0);
  count = addSentence(count, sentence('ignore'));
  const two = totals(count);
  assert.equal(two.useful, one.useful);
  assert.equal(two.wrongs, 1);
  assert.equal(two.wrong, one.useful);
  assert.equal(two.total, two.listening + two.wrong + two.useful);
  assert.ok(silenceSeconds(two.wrong) > 3600);                 // one wrong detection costs as much as hours of silence
});

test('the name alone is useful, and so are the fixed sentences made for the robot', () => {
  assert.equal(totals(addSentence(emptyCount(), sentence('name-only'))).wrongs, 0);
  const t = totals(addPrepared(emptyCount(), 'piper:fr_FR-siwis-low', { seconds: 1, rate: 16000 }));
  assert.ok(t.useful > 2.5e9 && t.useful < 3.5e9);
});

test('the counter is still seen to run after a detection', () => {
  const after = totals({ ...emptyCount(), frames: 0, wrong: 390e9 }).total;
  const oneSecondLater = totals({ ...emptyCount(), frames: second, wrong: 390e9 }).total;
  assert.notEqual(ticking(oneSecondLater), ticking(after));
  assert.match(ticking(58.5e6), /^58 millions$/);
  assert.equal(ticking(0), '0');
});
