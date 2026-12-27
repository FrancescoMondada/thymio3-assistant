// Fake services for the tests of the chain and of the engine: a Brain that answers from a table, a voice, a robot and ears that write down
// what they were asked.
import { encodeForThymio } from '../src/mp3.js';
import { storedName } from '../src/stored.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function fakeServices({ robot = true, stored = ['think', 'ok', 'sorry'].map((k) => storedName(k)), script = 'forward(10)', chat = 'Je suis Thymio.', thinkMs = 40, scriptMs = 30, scriptResult = {}, llmFails = null, thinkFails = false } = {}) {
  const calls = [];
  const llm = {
    label: 'fake-brain', device: 'webgpu',
    async run(text, { mode, onToken }) {
      calls.push(`llm ${mode}`);
      await sleep(10);
      if (llmFails) throw new Error(llmFails);
      const out = mode === 'chat' ? chat : script;
      onToken?.(out);
      return { text: out, tokens: 5, promptTokens: 100, ttftMs: 5, totalMs: 10, tokPerS: 30 };
    },
  };
  const tts = { label: 'fake-voice', device: 'wasm', async run(text) { calls.push('tts'); const rate = 22050; return { pcm: new Float32Array(rate).map((_, i) => 0.2 * Math.sin(i / 20)), rate, seconds: 1 }; } };
  const ears = { mute() { calls.push('mute'); }, unmute() { calls.push('unmute'); } };
  const speaker = { async play(mp3, seconds) { calls.push('speaker'); } };
  const robotApi = robot ? {
    has: (n) => stored.includes(n),
    secondsOf: () => 1.5,
    async playStored(name) { calls.push(`say ${name}`); await sleep(thinkMs); calls.push(`said ${name}`); return { ackMs: 1, endMs: thinkMs, stdout: thinkFails ? 'Traceback: no such file' : '' }; },
    async runUserScript(code, { sound, onStart }) {
      calls.push(`script ${sound}`);
      setTimeout(() => onStart?.(), 20);
      return { ackMs: 5, done: sleep(scriptMs).then(() => ({ endMs: 30, stdout: 'vc:go vc:sound 1500 True vc:end vc:fin', timedOut: false, ...scriptResult })) };
    },
    async sendAndPlay(mp3, seconds, { onSent, beforePlay }) {
      calls.push('send'); await sleep(10); onSent({ uploadMs: 10 });
      await beforePlay(); calls.push('play'); await sleep(10);
      return { uploadMs: 10, playTotalMs: 1100, startOverheadMs: 100, ended: true, playRetried: false, firstPlayError: null };
    },
    async stop() { calls.push('stop'); },
  } : null;
  const services = { llm, tts, encode: (pcm, rate) => encodeForThymio(pcm, rate), robot: robotApi, speaker, ears };
  return { services, calls };
}
