import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrace } from '../src/trace.js';
import { createEngine } from '../src/engine.js';
import { fakeServices, sleep } from './fakes.js';

const audio = (seconds = 2, at = 0) => ({ audio: new Float32Array(16000 * seconds), seconds, startedAt: at, endedAt: at + seconds * 1000, voiceStartedAt: at, voiceEndedAt: at + seconds * 1000, source: 'file' });

function setup({ heard = [], services = {}, graceMs = 3000, whenFree } = {}) {
  const trace = createTrace();
  const { services: svc, calls } = fakeServices(services);
  const log = { sentences: [], results: [], dropped: [], phases: [], gets: 0, called: [] };
  let n = 0;
  const engine = createEngine({
    trace,
    getStt: () => ({ device: 'webgpu', entry: { id: 'fake-stt' } }),
    getLang: () => 'fr',
    getServices: () => { log.gets++; return svc; },
    readSpeech: async () => { await sleep(10); return { text: heard[n++] ?? '', ms: 10 }; },
    onSentence: (x) => log.sentences.push({ text: x.text, type: x.decision.type, busyWith: x.decision.busyWith, source: x.source, joined: x.decision.joined, order: x.decision.text }),
    onResult: (x) => log.results.push(x),
    onDropped: (info, why, busyWith, typed) => log.dropped.push({ why, busyWith, typed }),
    onPhase: (p) => log.phases.push(p),
    onCalled: (on) => log.called.push(on),
    getGraceMs: () => graceMs,
    whenFree,
  });
  return { engine, log, calls, trace };
}

test('a sentence without the name is read and ignored: the Brain is never asked', async () => {
  const t = setup({ heard: ['Aujourd\'hui il fait beau.'] });
  t.engine.submit(audio());
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['ignore']);
  assert.equal(t.log.gets, 0);
  assert.equal(t.calls.length, 0);
  assert.deepEqual(t.log.phases, ['reading', null]);
});

test('"Thymio" alone gives nothing to do', async () => {
  const t = setup({ heard: ['Thymio.'] });
  t.engine.submit(audio(1));
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['name-only']);
  assert.equal(t.calls.length, 0);
});

test('a command goes to the chain, and the page is told twice: the decision at once, the result at the end', async () => {
  const t = setup({ heard: ['Thymio, avance de dix centimètres.'] });
  t.engine.submit(audio());
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => [x.type, x.text]), [['command', 'Thymio, avance de dix centimètres.']]);
  assert.equal(t.log.results.length, 1);
  assert.equal(t.log.results[0].result.kind, 'program');
  assert.equal(t.log.results[0].result.text, 'avance de dix centimètres.');
  assert.equal(t.log.phases.at(-1), null);
  assert.ok(t.log.phases.includes('thinking'));
  const names = t.trace.sentences[0].spans.map((x) => `${x.station}/${x.name}`);
  assert.deepEqual(names.slice(0, 4), ['ears/capture', 'ears/cut', 'reader/read', 'name/check']);
  assert.ok(names.includes('brain/write') && names.includes('body/run'));
});

test('one thing at a time: a sentence that arrives while a command is handled is not read at all', async () => {
  const t = setup({ heard: ['Thymio, avance.', 'Thymio, recule.'], services: { scriptMs: 150 } });
  t.engine.submit(audio());
  await sleep(120);                                           // the first command is being handled now
  assert.equal(t.engine.busy?.text, 'avance.');
  assert.equal(t.engine.submit(audio()), false);
  await t.engine.idle();
  assert.deepEqual(t.log.dropped, [{ why: 'busy', busyWith: 'avance.', typed: undefined }]);
  assert.equal(t.log.results.length, 1);
  assert.equal(t.engine.busy, null);
});

test('a sentence that was already being read when the command began is found busy after it is read', async () => {
  const t = setup({ heard: ['Thymio, avance.', 'Thymio, recule.'], services: { scriptMs: 150 } });
  t.engine.submit(audio());
  t.engine.submit(audio());                                    // queued behind the first
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['command', 'busy']);
  assert.equal(t.log.sentences[1].busyWith, 'avance.');
  assert.equal(t.log.results.length, 1);
  assert.equal(t.calls.filter((c) => c === 'llm script').length, 1);
});

test('after the command is over, the next one is handled', async () => {
  const t = setup({ heard: ['Thymio, avance.', 'Thymio, recule.'] });
  t.engine.submit(audio());
  await t.engine.idle();
  t.engine.submit(audio());
  await t.engine.idle();
  assert.deepEqual(t.log.results.map((x) => x.result.kind), ['program', 'program']);
});

test('a typed sentence goes through the name check and the chain like a spoken one', async () => {
  const t = setup();
  await t.engine.submitText('Thymio, qui es-tu ?');
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => [x.type, x.source]), [['command', 'typed']]);
  await t.engine.submitText('bonjour tout le monde');
  assert.equal(t.log.sentences.at(-1).type, 'ignore');
});

test('an error of the Brain is reported for the sentence and the engine is free again', async () => {
  const t = setup({ heard: ['Thymio, avance.', 'Thymio, recule.'], services: { llmFails: 'GPU lost' } });
  t.engine.submit(audio());
  await t.engine.idle();
  assert.match(t.log.results[0].error, /GPU lost/);
  assert.equal(t.engine.busy, null);
  t.engine.submit(audio());
  await t.engine.idle();
  assert.equal(t.log.results.length, 2);
});

test('too many sentences waiting: the extra one is dropped and reported', async () => {
  const t = setup({ heard: ['a', 'b', 'c', 'd', 'e'] });
  const ok = [1, 2, 3, 4, 5].map(() => t.engine.submit(audio()));
  await t.engine.idle();
  assert.deepEqual(ok, [true, true, true, false, false]);
  assert.deepEqual(t.log.dropped.map((d) => d.why), ['queue', 'queue']);
});

test('"Thymio", a pause, then the order (cut in two by the Ears): the order is handled', async () => {
  const t = setup({ heard: ['Thymio.', 'Avance de dix centimètres.'] });
  t.engine.submit(audio(1, 0));                         // the voice ends at 1 s
  t.engine.submit(audio(2, 2500));                      // the next voice begins at 2.5 s: a pause of 1.5 s
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['name-only', 'command']);
  assert.equal(t.log.sentences[1].joined, true);
  assert.equal(t.log.results.length, 1);
  assert.equal(t.log.results[0].result.text, 'Avance de dix centimètres.');
  assert.ok(t.trace.sentences[1].spans.find((x) => x.name === 'check').note.includes('1.5 s'));
  assert.deepEqual(t.log.called.slice(0, 2), [true, false]);       // the page was told: waiting for the order, then not any more
});

test('a sentence said long after "Thymio" alone is still ignored', async () => {
  const t = setup({ heard: ['Thymio.', 'Avance de dix centimètres.'] });
  t.engine.submit(audio(1, 0));
  t.engine.submit(audio(2, 20000));
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['name-only', 'ignore']);
  assert.equal(t.calls.length, 0);
});

test('the pause can be turned off', async () => {
  const t = setup({ heard: ['Thymio.', 'Avance de dix centimètres.'], graceMs: 0 });
  t.engine.submit(audio(1, 0));
  t.engine.submit(audio(2, 2500));
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['name-only', 'ignore']);
});

test('a typed "Thymio" and then a typed order, one after the other: put together', async () => {
  const t = setup();
  await t.engine.submitText('Thymio');
  await t.engine.submitText('avance de dix centimètres');
  await t.engine.idle();
  assert.deepEqual(t.log.sentences.map((x) => x.type), ['name-only', 'command']);
});

test('an order that comes while the robot receives its phrases waits for the end, then is carried out', async () => {
  let end;
  let writing = new Promise((r) => { end = r; });
  const t = setup({ heard: ['Thymio, avance.'], whenFree: () => writing });
  t.engine.submit(audio());
  await sleep(40);
  assert.equal(t.log.gets, 0, 'what the robot has is looked at after the writing');
  assert.equal(t.log.phases.at(-1), 'preparing');
  writing = null; end();
  await t.engine.idle();
  assert.equal(t.log.results[0].result.kind, 'program');
});
