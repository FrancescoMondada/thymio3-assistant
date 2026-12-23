import { test } from 'node:test';
import assert from 'node:assert/strict';
import { knownIds, keepKnown } from '../src/piper-ids.js';

const small = { phoneme_id_map: { _: [0], '^': [1], $: [2], ' ': [3], a: [14], b: [15] } };

test('the ids a voice knows come from its own phoneme map', () => {
  assert.deepEqual([...knownIds(small)].sort((x, y) => x - y), [0, 1, 2, 3, 14, 15]);
});

test('phonemes the voice does not know are skipped, the others keep their order', () => {
  const known = knownIds(small);
  assert.deepEqual(keepKnown([1, 0, 14, 0, 141, 0, 15, 0, 129, 2], known), [1, 0, 14, 0, 0, 15, 0, 2]);
  assert.deepEqual(keepKnown([1n, 0n, 141n, 15n], known), [1n, 0n, 15n], 'also with the int64 values onnxruntime holds');
});
