// Changing the voice must really change the voice. The Piper web library keeps ONE session and hands it back, with the first voice's network
// and reading rules, to whoever asks for another voice: German was then read by the French voice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as piper from '@mintplex-labs/piper-tts-web';
import { loadTts, disposeTts } from '../src/tts.js';

test('each Piper voice that is loaded gets its own network', async (t) => {
  const loaded = [];
  t.mock.method(piper.TtsSession.prototype, 'init', async function () { loaded.push(this.voiceId); });          // (no download)
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ phoneme_id_map: { a: [1] } }) }));
  const first = await loadTts({ engine: 'piper', voice: 'fr_FR-siwis-medium' });
  const second = await loadTts({ engine: 'piper', voice: 'de_DE-thorsten-medium' });
  assert.deepEqual(loaded, ['fr_FR-siwis-medium', 'de_DE-thorsten-medium']);
  assert.notEqual(second.session, first.session);

  let freed = 0;
  await disposeTts({ ...first, net: { release: async () => { freed++; } } });
  assert.equal(freed, 1, 'the network of the voice that is left is freed');
});
