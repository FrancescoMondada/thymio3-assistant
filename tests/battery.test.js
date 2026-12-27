import test from 'node:test';
import assert from 'node:assert/strict';
import { volts, charge } from '../src/battery.js';

test('the battery comes in millivolts, and is said as a share of a full one', () => {
  assert.equal(volts(3900), 3.9);
  assert.equal(volts(3.9), 3.9);
  assert.equal(volts(undefined), null);
  assert.equal(volts(0), null);
  assert.equal(charge(3.3), 0);
  assert.equal(charge(3.75), 50);
  assert.equal(charge(4.3), 100);
  assert.equal(charge(null), null);
});
