import test from 'node:test';
import assert from 'node:assert/strict';
import { gpuMissing, LLM_MODELS } from '../src/models.js';

const chip = { gpu: { fallback: false } };

test('a computer without a usable graphics chip is recognised, for the models that need one', () => {
  assert.equal(gpuMissing(null, 'webllm-coder-15'), false, 'not looked at yet: nothing is said');
  assert.equal(gpuMissing(chip, 'webllm-coder-15'), false);
  assert.equal(gpuMissing({ gpu: null }, 'webllm-coder-15'), true);
  assert.equal(gpuMissing({ gpu: { fallback: true } }, 'webllm-coder-15'), true, 'a chip imitated by the processor');
});

test('choosing a model that also runs on the processor lifts the warning', () => {
  for (const x of LLM_MODELS) assert.equal(gpuMissing({ gpu: null }, x.id), x.engine === 'webllm', x.id);
});
