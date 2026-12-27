import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhraseKeeper } from '../src/phrases.js';
import { sleep } from './fakes.js';

function setup({ missing = true } = {}) {
  const t = { missing, writes: 0, release: null };
  t.busy = Promise.resolve();
  t.keeper = createPhraseKeeper({
    needed: () => t.missing,
    idle: () => t.busy,
    write: async () => { t.writes++; t.missing = false; await sleep(20); },
  });
  return t;
}

test('missing phrases are written once, however many things ask for it at the same moment', async () => {
  const t = setup();
  await Promise.all([t.keeper.check(), t.keeper.check()]);
  assert.equal(t.writes, 1);
  assert.equal(t.keeper.writing, null);
});

test('nothing is written when the robot has them; the button writes them again', async () => {
  const t = setup({ missing: false });
  await t.keeper.check();
  assert.equal(t.writes, 0);
  await t.keeper.store();
  assert.equal(t.writes, 1);
});

test('the writing waits for the end of an order, and is not announced before it begins', async () => {
  const t = setup();
  let end;
  t.busy = new Promise((r) => { end = r; });
  const done = t.keeper.check();
  await sleep(10);
  assert.equal(t.writes, 0);
  assert.equal(t.keeper.writing, null, 'an order must not wait for a writing that waits for the order');
  end();
  await sleep(5);
  assert.ok(t.keeper.writing);
  await done;
  assert.equal(t.writes, 1);
});
