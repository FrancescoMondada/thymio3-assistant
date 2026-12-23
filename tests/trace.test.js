import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrace, durationMs, ordered, activeAt, extent, workedMs } from '../src/trace.js';

const clock = () => { let t = 0; const f = () => t; f.set = (v) => { t = v; }; f.add = (v) => { t += v; }; return f; };

test('a span records its start, end and duration, and its result is returned', async () => {
  const now = clock();
  const trace = createTrace({ now });
  const s = trace.sentence('Thymio, avance');
  now.set(100);
  const r = await s.run({ station: 'reader', name: 'read', device: 'gpu', model: 'whisper-small' }, async (span) => { now.add(1100); span.bytes = 586e6; span.ops = 1e12; return 'ok'; });
  assert.equal(r, 'ok');
  const sp = s.data.spans[0];
  assert.deepEqual([sp.station, sp.name, sp.device, sp.model, sp.status, sp.start, sp.end], ['reader', 'read', 'gpu', 'whisper-small', 'done', 100, 1200]);
  assert.equal(durationMs(sp), 1100);
  assert.equal(sp.number, 1);
  assert.equal(sp.bytes, 586e6);
});

test('spans are numbered in the order they are asked for, per sentence', async () => {
  const trace = createTrace({ now: clock() });
  const a = trace.sentence('a'), b = trace.sentence('b');
  await a.run({ station: 'ears', name: 'cut' }, async () => {});
  await a.run({ station: 'reader', name: 'read' }, async () => {});
  await b.run({ station: 'ears', name: 'cut' }, async () => {});
  assert.deepEqual(a.data.spans.map((s) => s.number), [1, 2]);
  assert.deepEqual(b.data.spans.map((s) => s.number), [1]);
  assert.notEqual(a.data.spans[0].id, b.data.spans[0].id);
});

test('an error is recorded in the span and thrown again', async () => {
  const trace = createTrace({ now: clock() });
  const s = trace.sentence('x');
  await assert.rejects(() => s.run({ station: 'brain', name: 'write' }, async () => { throw new Error('model failed'); }), /model failed/);
  assert.equal(s.data.spans[0].status, 'error');
  assert.equal(s.data.spans[0].error, 'model failed');
  assert.notEqual(s.data.spans[0].end, null);
});

test('events arrive in order: sentence, waiting, start, end; a failing listener never stops the engine', async () => {
  const trace = createTrace({ now: clock() });
  const seen = [];
  trace.on((type) => seen.push(type));
  trace.on(() => { throw new Error('bad listener'); });
  const s = trace.sentence('x');
  await s.run({ station: 'ears', name: 'cut' }, async () => {});
  s.end();
  assert.deepEqual(seen, ['sentence', 'waiting', 'start', 'end', 'sentence-end']);
});

test('the gate stops a span before it starts, and the wait is not counted in its duration', async () => {
  const now = clock();
  const trace = createTrace({ now });
  let release;
  trace.setGate((spec) => new Promise((res) => { release = res; }));
  assert.equal(trace.gated, true);
  const s = trace.sentence('x');
  const done = s.run({ station: 'reader', name: 'read' }, async () => { now.add(500); return 1; });
  await Promise.resolve();
  assert.equal(s.data.spans[0].status, 'waiting');
  assert.equal(s.data.spans[0].start, null);
  now.add(20000);                                       // the child is explaining something to the class
  release();
  await done;
  const sp = s.data.spans[0];
  assert.equal(sp.waitedMs, 20000);
  assert.equal(durationMs(sp), 500);
  assert.equal(workedMs(s.data), 500);
  trace.setGate(null);
  assert.equal(trace.gated, false);
});

test('spans that overlap (the thinking sound while the Brain writes) are ordered by start and found by time', async () => {
  const now = clock();
  const trace = createTrace({ now });
  const s = trace.sentence('x');
  let endA, endB;
  const a = s.run({ station: 'brain', name: 'write' }, () => new Promise((r) => { endA = r; }));
  now.set(1000);
  const b = s.run({ station: 'body', name: 'thinking sound' }, () => new Promise((r) => { endB = r; }));
  await Promise.resolve();
  now.set(2000); endB(); await b;
  now.set(5000); endA(); await a;
  assert.deepEqual(ordered(s.data).map((x) => x.name), ['write', 'thinking sound']);
  assert.deepEqual(activeAt(s.data, 1500).map((x) => x.name), ['write', 'thinking sound']);
  assert.deepEqual(activeAt(s.data, 3000).map((x) => x.name), ['write']);
  assert.deepEqual(activeAt(s.data, 5000), []);
  assert.deepEqual(extent(s.data), { start: 0, end: 5000 });
});

test('a wait at the gate between two operations is taken out of the sentence time, the first one is not in it at all', async () => {
  const now = clock();
  const trace = createTrace({ now });
  const releases = [];
  trace.setGate(() => new Promise((res) => releases.push(res)));
  const s = trace.sentence('x');
  const first = s.run({ station: 'ears', name: 'cut' }, async () => { now.add(100); });
  now.add(7000); releases[0](); await first;          // 7 s before the first operation: outside the extent
  const second = s.run({ station: 'reader', name: 'read' }, async () => { now.add(1000); });
  now.add(4000); releases[1](); await second;         // 4 s between the two: not worked
  assert.deepEqual(extent(s.data), { start: 7000, end: 12100 });
  assert.equal(workedMs(s.data), 1100);
});

test('export is plain data that survives JSON, and clear empties the record', async () => {
  const trace = createTrace({ now: clock() });
  const s = trace.sentence('Thymio, recule');
  await s.run({ station: 'ears', name: 'cut' }, async (span) => { span.outputs = { seconds: 2.4 }; });
  s.end();
  const copy = JSON.parse(JSON.stringify(trace.export()));
  assert.equal(copy[0].label, 'Thymio, recule');
  assert.deepEqual(copy[0].spans[0].outputs, { seconds: 2.4 });
  trace.clear();
  assert.equal(trace.sentences.length, 0);
});

test('record() writes an operation that was measured elsewhere, in the same list', async () => {
  const trace = createTrace({ now: clock() });
  const s = trace.sentence('x');
  const sp = s.record({ station: 'ears', name: 'cut', device: 'cpu' }, { start: 100, end: 2500, outputs: { seconds: 2.4 } });
  await s.run({ station: 'reader', name: 'read' }, async () => {});
  assert.deepEqual([sp.number, sp.status, durationMs(sp), sp.outputs.seconds], [1, 'done', 2400, 2.4]);
  assert.deepEqual(s.data.spans.map((x) => x.number), [1, 2]);
});

test('begin() opens an operation that is closed from elsewhere, once; the gate waits before it starts', async () => {
  const now = clock();
  const trace = createTrace({ now });
  let release;
  trace.setGate(() => new Promise((res) => { release = res; }));
  const s = trace.sentence('x');
  const opening = s.begin({ station: 'body', name: 'send', device: 'bluetooth' });
  await Promise.resolve();
  assert.equal(s.data.spans[0].status, 'waiting');
  now.add(3000); release();
  const h = await opening;
  now.add(700);
  h.end({ outputs: { bytes: 5000 } });
  h.end({ outputs: { bytes: 1 } });                       // a second end changes nothing
  h.fail(new Error('too late'));
  const sp = s.data.spans[0];
  assert.deepEqual([sp.status, sp.waitedMs, durationMs(sp), sp.outputs.bytes, sp.error], ['done', 3000, 700, 5000, null]);
  trace.setGate(null);
  const h2 = await s.begin({ station: 'body', name: 'play' });
  h2.fail(new Error('Audio play error'));
  assert.deepEqual([s.data.spans[1].status, s.data.spans[1].error], ['error', 'Audio play error']);
});
