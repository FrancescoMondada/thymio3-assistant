import test from 'node:test';
import assert from 'node:assert/strict';
import { watchOutput } from '../src/run-output.js';

const out = (target, text) => target.dispatchEvent(new CustomEvent('thymio-std-out-values', { detail: text }));
const end = (target) => target.dispatchEvent(new CustomEvent('thymio-python-execution-status', { detail: false }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a line that arrives a second after the script has ended is still heard (the firmware sends short output late)', async () => {
  const target = new EventTarget();
  const w = watchOutput(target, 20000, { endMark: /vc:fin/ });
  out(target, 'vc:go\n');
  end(target);
  await sleep(1000);
  out(target, 'vc:told blue vc:fin\n');
  const r = await w.ended;
  assert.ok(r.out.includes('vc:told blue'), r.out);
  assert.ok(r.endAt !== null);
});

test('when the last line is already there, the end is not delayed', async () => {
  const target = new EventTarget();
  const t0 = Date.now();
  const w = watchOutput(target, 20000, { endMark: /vc:fin/ });
  out(target, 'vc:fin\n');
  end(target);
  await w.ended;
  assert.ok(Date.now() - t0 < 600);
});

test('no end reported: the watch gives up after maxMs', async () => {
  const w = watchOutput(new EventTarget(), 50, {});
  assert.equal((await w.ended).endAt, null);
});
