import test from 'node:test';
import assert from 'node:assert/strict';
import { createStepper } from '../src/stepper.js';
import { createTrace } from '../src/trace.js';
import { envelope, squeeze } from '../src/draw.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

test('step by step: each operation waits for Next, two waiting ones are let through one by one', async () => {
  const seen = [];
  const stepper = createStepper({ onChange: ({ pending }) => seen.push(pending?.name ?? null) });
  const trace = createTrace();
  trace.setGate(stepper.gate);
  stepper.set(true);
  const s = trace.sentence('x');
  const done = [];
  const a = s.run({ station: 'body', name: 'say-thinking' }, async () => done.push('a'));
  const b = s.run({ station: 'brain', name: 'write' }, async () => done.push('b'));
  await tick();
  assert.deepEqual(done, []);
  assert.equal(stepper.pending.name, 'say-thinking');
  stepper.next();
  await a;
  assert.deepEqual(done, ['a']);
  assert.equal(stepper.pending.name, 'write');
  stepper.next();
  await b;
  assert.equal(stepper.pending, null);
  assert.equal(seen.at(-1), null);
});

test('leaving step by step lets everything go', async () => {
  const stepper = createStepper();
  stepper.set(true);
  let passed = false;
  const wait = stepper.gate({}, { name: 'x' }).then(() => { passed = true; });
  stepper.set(false);
  await wait;
  assert.equal(passed, true);
  await stepper.gate({}, { name: 'y' });                  // nothing waits any more
});

test('the outline of a sound is scaled to its loudest point', () => {
  assert.deepEqual(envelope([0, 0.1, -0.5, 0.2], 2), [0.2, 1]);
  assert.deepEqual(envelope([0, 0, 0, 0], 2), [0, 0]);
  assert.deepEqual(envelope(null), []);
});

test('the time axis squeezes the moments where nothing happens', () => {
  const axis = squeeze([{ start: 0, end: 100 }, { start: 50, end: 200 }, { start: 5200, end: 5300 }], 60);
  assert.equal(axis.length, 360);
  assert.equal(axis.at(0), 0);
  assert.equal(axis.at(200), 200);
  assert.equal(axis.at(5200), 260);
  assert.equal(axis.at(5300), 360);
});
