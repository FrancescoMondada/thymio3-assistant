import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gpuProblem, LLM_MODELS, WEBLLM_STORAGE_BUFFERS } from '../src/models.js';

const chip = { gpu: { fallback: false, storageBuffers: 10 } };

test('a computer without a usable graphics chip is recognised, for the models that need one', () => {
  assert.equal(gpuProblem(null, 'webllm-coder-15'), null, 'not looked at yet: nothing is said');
  assert.equal(gpuProblem(chip, 'webllm-coder-15'), null);
  assert.equal(gpuProblem({ gpu: null }, 'webllm-coder-15'), 'none');
  assert.equal(gpuProblem({ gpu: { fallback: true } }, 'webllm-coder-15'), 'none', 'a chip imitated by the processor');
  assert.equal(gpuProblem({ gpu: { fallback: false, storageBuffers: 9 } }, 'webllm-coder-15'), 'limited', 'Firefox on a Mac');
});

test('choosing a model that also runs on the processor lifts the warning', () => {
  for (const x of LLM_MODELS) assert.equal(gpuProblem({ gpu: null }, x.id), x.engine === 'webllm' ? 'none' : null, x.id);
});

test('the library still asks for the number of buffers the warning is based on', () => {
  const library = readFileSync(new URL('../node_modules/@mlc-ai/web-llm/lib/index.js', import.meta.url), 'utf8');
  assert.match(library, new RegExp(`requiredMaxStorageBuffersPerShaderStage = ${WEBLLM_STORAGE_BUFFERS};`));
});
