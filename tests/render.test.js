// The screens are really drawn, with attempts as the app records them: a screen that throws while it is drawn leaves a white page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { UI_LANGS } from '../src/i18n.js';
import { emptyCount } from '../src/counter.js';

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
let server, trace, i18n, views;

before(async () => {
  server = await createServer({
    root: path('..'),
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^(\.\.?\/)+assistant\.js$/, replacement: path('./assistant-stub.js') }] },
  });
  const load = (p) => server.ssrLoadModule(p);
  ({ trace } = await load('/tests/assistant-stub.js'));
  i18n = await load('/src/i18n.js');
  views = {
    Journey: (await load('/src/views/Journey.jsx')).default,
    Assistant: (await load('/src/views/Assistant.jsx')).default,
    Card: (await load('/src/views/Card.jsx')).default,
    Memory: (await load('/src/views/Memory.jsx')).default,
  };
});
after(() => server?.close());

const model = (id, extra) => ({ id, status: 'ready', progress: 1, text: '', loadMs: 100, device: 'webgpu', error: null, journey: null, ...extra });
const state = (extra) => ({
  env: null, lang: 'fr', mode: 'transparent', view: 'journey', showProgram: true, step: { on: false, pending: null }, counter: emptyCount(),
  team: { items: null, weights: null, error: null, ears: null, lastScript: null, measured: null },
  models: { stt: model('whisper-small'), llm: model('webllm-coder-15'), tts: model('tts', { engine: 'piper', voice: 'fr_FR-siwis-medium' }) },
  ears: { status: 'off', error: null }, settings: {}, called: false, meter: { speech: 0, rms: 0, speaking: false },
  robot: { supported: true, status: 'on', name: 'Thymio', firmware: '1.10', battery: 4, error: null, files: [], sounds: { status: 'ready', text: '' } },
  phase: null, live: '', sentences: [], ...extra,
});

// one operation of each kind, with what it records
const OPERATIONS = [
  ['ears', 'capture', 'mic', null, null, { seconds: 2, wave: [0.1, 1, 0.4] }],
  ['ears', 'cut', 'cpu', null, null, { seconds: 2 }],
  ['reader', 'read', 'webgpu', 'whisper-small', { seconds: 2 }, { text: 'Thymio, avance' }],
  ['name', 'check', 'cpu', null, { text: 'Thymio, avance' }, { type: 'command', heardName: 'Thymio' }],
  ['body', 'say-thinking', 'robot', null, null, { ackMs: 40 }],
  ['brain', 'write', 'webgpu', 'Qwen2.5-Coder-1.5B-Instruct', null, { tokens: 4, promptTokens: 300, ttftMs: 100, tokPerS: 20, pieces: ['forward', '(', '10', ')'] }],
  ['brain', 'answer', 'webgpu', 'Qwen2.5-Coder-1.5B-Instruct', null, { tokens: 3, promptTokens: 200, raw: 'Bonjour.' }],
  ['checker', 'check', 'cpu', null, null, { ok: true, code: 'forward(10)', problems: [], fixes: [] }],
  ['checker', 'check', 'cpu', null, null, { ok: false, code: 'import os', problems: ['line 1: "import" is not accepted'], fixes: [] }],
  ['mouth', 'voice', 'cpu', 'piper:fr_FR-siwis-medium', { text: 'Bonjour.' }, { seconds: 1, rate: 22050, wave: [0.5] }],
  ['mouth', 'mp3', 'cpu', null, null, { seconds: 1, pcmBytes: 44100, bytes: 2000 }],
  ['body', 'send', 'bluetooth', null, null, { bytes: 2000, uploadMs: 500 }],
  ['body', 'upload', 'bluetooth', null, null, { bytes: 120, uploadMs: 80 }],
  ['body', 'run', 'robot', null, null, { soundExpectedMs: 1500, stdout: 'ok' }],
  ['body', 'play', 'speaker', null, null, { seconds: 1 }],
];

// an attempt in the trace and its line in the conversation, as assistant.js keeps them
function attempt(result) {
  trace.sentences.length = 0;
  const s = trace.sentence('Thymio, avance');
  OPERATIONS.forEach(([station, name, device, modelName, inputs, outputs], i) => {
    s.record({ station, name, device, model: modelName }, { start: 1000 + i * 100, end: 1090 + i * 100, inputs, outputs });
  });
  s.data.decision = { type: 'command' };
  s.end();
  return { id: s.data.id, at: Date.now(), text: 'Thymio, avance', decision: { type: 'command' }, result };
}

const RESULTS = {
  'a question, answered': { kind: 'answer', say: 'Bonjour.', notes: [] },
  'an order the robot ran, with a remark': { kind: 'program', code: 'forward(10)', said: null, notes: [{ french: 'Le programme n’avait rien à dire.' }] },
  'an order without a robot': { kind: 'program', code: 'forward(10)', notRun: true, notes: [] },
  'a refused order': { kind: 'refused', notes: [] },
};

for (const [what, result] of Object.entries(RESULTS)) {
  test(`both modes can be drawn after ${what}, in every language`, () => {
    for (const lang of UI_LANGS) {
      i18n.setUiLang(lang);
      const s = state({ lang, sentences: [attempt(result)] });
      const journey = renderToString(createElement(views.Journey, { s }));
      assert.match(journey, /class="attempt open"/);
      assert.match(journey, /class="opcard/);
      assert.ok(renderToString(createElement(views.Assistant, { s })).length > 100);
    }
  });
}

test('the detail of every operation can be drawn, in every language', () => {
  const s = state({ sentences: [attempt(RESULTS['a question, answered'])] });
  const spans = trace.sentences[0].spans;
  for (const lang of UI_LANGS) {
    i18n.setUiLang(lang);
    for (const span of spans) assert.match(renderToString(createElement(views.Card, { s: { ...s, lang }, span, spans })), /class="opcard done"/);
  }
});

test('the picture of the models and the memory can be drawn', () => {
  for (const lang of UI_LANGS) {
    i18n.setUiLang(lang);
    assert.ok(renderToString(createElement(views.Memory, { s: state({ lang, view: 'memory' }) })).length > 100);
  }
});
