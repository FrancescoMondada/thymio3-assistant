// The controller: loads the models, connects the robot, opens the Ears, sends each sentence through the engine, keeps what the page shows.
import { createStore } from './store.js';
import { createTrace, recent } from './trace.js';
import { createEngine } from './engine.js';
import { createEars, DEFAULT_EARS, streamFromAudio, SAMPLE_RATE } from './listen.js';
import { loadStt, runStt, disposeStt } from './stt.js';
import { loadLlm, runLlm, disposeLlm } from './llm.js';
import { loadTts, runTts, disposeTts } from './tts.js';
import { encodeForThymio } from './mp3.js';
import { checkFirmwareAudio } from './firmware-audio.js';
import { STT_MODELS, LLM_MODELS, TTS_ENGINES, gpuProblem } from './models.js';
import { storedPlan, isPhrase } from './stored.js';
import { createPhraseKeeper } from './phrases.js';
import * as robot from './robot.js';
import { getEnvironment, autoDevice } from './env.js';
import { probe } from './probe.js';
import { takeInventory, forgetFiles, countWebllmWeights } from './inventory.js';
import { createStepper } from './stepper.js';
import { emptyCount, addSentence, addPrepared } from './counter.js';
import { t, later, num, setUiLang, UI_LANGS } from './i18n.js';

export const trace = createTrace();

const voicesFor = (engine, lang) => TTS_ENGINES.find((e) => e.id === engine)?.voices[lang] ?? [];
const firstVoice = (engine, lang) => voicesFor(engine, lang)[0]?.[0] ?? '';
const idle = (extra = {}) => ({ status: 'idle', progress: 0, text: '', loadMs: null, device: null, error: null, journey: null, ...extra });
// what is kept from one visit to the next
const keep = (key, value) => { try { localStorage.setItem(`thymio-assistant-${key}`, value); } catch { /* private window */ } };
const kept = (key, allowed) => { try { const v = localStorage.getItem(`thymio-assistant-${key}`); return allowed.includes(v) ? v : allowed[0]; } catch { return allowed[0]; } };

// the language of everything: what is shown, heard and said. It is kept from one visit to the next.
const startLang = kept('lang', UI_LANGS);
setUiLang(startLang);

export const store = createStore({
  env: null,
  lang: startLang,
  mode: kept('mode', ['assistant', 'transparent']),
  view: kept('view', ['journey', 'memory']),     // the two pictures of the transparent mode
  theme: kept('theme', ['auto', 'light', 'dark']),
  showProgram: kept('program', ['no', 'yes']) === 'yes',
  step: { on: false, pending: null },           // step by step: the operation that waits for "Next"
  tick: 0,                                      // counts the changes of the trace, so that the journey is drawn again
  counter: emptyCount(),                        // every calculation since the page was opened (counter.js)
  team: { items: null, weights: null, error: null, ears: null, lastScript: null, measured: null },
  models: {
    stt: idle({ id: 'whisper-small' }),
    llm: idle({ id: 'webllm-coder-15', gpuMemoryMB: null }),
    tts: idle({ engine: 'piper', voice: firstVoice('piper', startLang) }),
  },
  ears: { status: 'off', error: null },
  settings: { ...DEFAULT_EARS, afterNameMs: 3000 },     // afterNameMs: the longest pause allowed between "Thymio" alone and the order (0 = none)
  called: false,                    // "Thymio" was heard alone: the order may follow
  meter: { speech: 0, rms: 0, speaking: false },
  robot: { supported: robot.robotSupported(), status: 'off', name: null, firmware: null, battery: null, error: null, files: [], sounds: { status: 'unknown', text: '' } },
  phase: null,                      // what the assistant is doing now (the calm screen): reading, thinking, writing, checking, answering, voice, speaking, acting
  live: '',                         // what the Brain has written so far
  waiting: 0,
  sentences: [],                    // newest first
});

const handles = { stt: null, llm: null, tts: null };
let ears = null;
let earsBack = null;                // the timer that gives the ears back a moment after a sound
const env = getEnvironment().then((e) => { store.set({ env: e }); return e; });

const setModel = (k, patch) => store.set((s) => ({ ...s, models: { ...s.models, [k]: { ...s.models[k], ...patch } } }));
const setRobot = (patch) => store.set((s) => ({ ...s, robot: { ...s.robot, ...patch } }));

// ---- models -------------------------------------------------------------------------------------------------------------------------

const disposers = { stt: disposeStt, llm: disposeLlm, tts: disposeTts };
async function invalidate(k) {
  const h = handles[k];
  handles[k] = null;
  setModel(k, idle());
  if (h) await disposers[k](h);
}

const setTeam = (patch) => store.set((s) => ({ ...s, team: { ...s.team, ...patch } }));

// the name under which the files of the chosen model are kept (see inventory.js)
export function modelName(k, m = store.get().models[k]) {
  if (k === 'stt') return m.id;
  if (k === 'tts') return m.voice;
  const entry = LLM_MODELS.find((x) => x.id === m.id);
  return entry?.model ?? entry?.repo.split('/')[1];
}

export async function refreshInventory() {
  try {
    const items = await takeInventory();
    const brain = items.find((i) => i.module === 'llm' && i.model === modelName('llm'));
    setTeam({ items, weights: brain ? await countWebllmWeights(brain) : null, error: null });
    return items;
  } catch (e) {
    setTeam({ error: later('Le stockage du navigateur ne peut pas être lu : {why}', { why: String(e?.message || e) }) });
    return [];
  }
}

// "forget": the module leaves the memory, and its files leave the disk
export async function forgetModel(item) {
  if (['stt', 'llm', 'tts'].includes(item.module) && item.model === modelName(item.module)) await invalidate(item.module);
  await forgetFiles(item);
  await refreshInventory();
}

// ordinary memory of the whole page, asked to the browser (Chrome; it can take 20 s)
export async function measureMemory() {
  setTeam({ measured: { status: 'measuring' } });
  try {
    const r = await performance.measureUserAgentSpecificMemory();
    setTeam({ measured: { status: 'done', bytes: r.bytes } });
  } catch (e) {
    setTeam({ measured: { status: 'refused', error: String(e?.message || e) } });
  }
}

export function setMode(mode) {
  keep('mode', mode);
  store.set({ mode });
  if (mode !== 'transparent') setStepMode(false);
}
export const setView = (view) => { keep('view', view); store.set({ view }); };
export const setTheme = (theme) => { keep('theme', theme); store.set({ theme }); };
export const setShowProgram = (on) => { keep('program', on ? 'yes' : 'no'); store.set({ showProgram: on }); };

// ---- step by step: every operation waits for "Next"; the microphone is not heard while a sentence is on its way ------------------------
let held = false;
const stepper = createStepper({ onChange: (step) => store.set({ step }) });
const hold = () => { if (!held) { held = true; earsApi.mute(); } };
const release = () => { if (held) { held = false; earsApi.unmute(); } };
export function setStepMode(on) {
  trace.setGate(on ? stepper.gate : null);
  stepper.set(on);
  if (!on) release();
}
export const nextStep = () => stepper.next();

// forgets the history of the attempts (what is being handled stays)
export function clearHistory() {
  const busy = trace.sentences.filter((x) => x.endedAt == null);
  trace.sentences.splice(0, trace.sentences.length, ...busy);
  store.set((s) => ({ ...s, sentences: s.sentences.filter((x) => busy.some((b) => b.id === x.id)), tick: s.tick + 1 }));
}

// Models are loaded one at a time: so what is counted while one loads is its own (see probe.js), and the times are not mixed.
let queue = Promise.resolve();
export function loadModel(k) {
  setModel(k, { status: 'loading', progress: 0, text: '', error: null });
  const next = queue.then(() => loadOne(k));
  queue = next.catch(() => {});
  return next;
}

async function loadOne(k) {
  await invalidate(k);
  setModel(k, { status: 'loading' });
  const m = store.get().models[k];
  const e = await env;
  const device = autoDevice(e);
  const fromDisk = (await refreshInventory()).some((i) => i.module === k && i.model === modelName(k, m));
  const done = probe.setOwner(k);
  const wasmBefore = probe.wasmBytes();
  const t0 = performance.now();
  let fetchedAt = null;                       // when the last file had arrived: before that the internet, after it the way into memory
  setModel(k, { journey: { fromDisk, fetched: false } });
  const onProgress = (p, text = '') => {
    if (/^Fetching/.test(text) || (!/^(Loading|Finish|Start)/.test(text) && p >= 0.999)) fetchedAt = performance.now();
    setModel(k, { progress: p || 0, text: text || '', journey: { fromDisk, fetched: fromDisk || (fetchedAt !== null && !/^Fetching/.test(text)) } });
  };
  try {
    let h;
    if (k === 'stt') {
      const entry = STT_MODELS.find((x) => x.id === m.id);
      h = { ...(await loadStt({ entry, device, onProgress })), entry };
    } else if (k === 'llm') {
      const entry = LLM_MODELS.find((x) => x.id === m.id);
      h = await loadLlm({ entry, device, hasF16: !!e.gpu?.shaderF16, onProgress });
    } else {
      if (!m.voice) throw new Error(t('Pas de voix pour cette langue avec ce moteur.'));
      h = await loadTts({ engine: m.engine, voice: m.voice, device, onProgress });
    }
    handles[k] = h;
    const t1 = performance.now();
    const downloaded = !fromDisk && fetchedAt !== null;
    setModel(k, {
      status: 'ready', progress: 1, text: '', loadMs: h.loadMs, device: h.device, error: null, gpuMemoryMB: h.gpuMemoryMB ?? null,
      journey: { fromDisk, fetched: true, downloadMs: downloaded ? fetchedAt - t0 : null, intoMemoryMs: downloaded ? t1 - fetchedAt : t1 - t0, wasmBytes: probe.wasmBytes() - wasmBefore, gpuBytes: probe.gpuBytes()[k] ?? 0 },
    });
    if (k === 'tts') phrases.check();                         // the robot may be waiting for its phrases
  } catch (err) {
    console.error(err);
    setModel(k, { status: 'error', error: String(err?.message || err), journey: null });
  } finally {
    done();
    await refreshInventory();
  }
}

export async function chooseModel(k, patch) {
  setModel(k, patch);
  await invalidate(k);
  setModel(k, patch);
}
export const loadAllModels = async () => {
  if (gpuProblem(await env, store.get().models.llm.id)) return;       // the screen says why (Talk.jsx)
  for (const k of ['stt', 'llm', 'tts']) if (store.get().models[k].status !== 'ready') await loadModel(k);
};
export const modelsReady = () => !!(handles.stt && handles.llm && handles.tts);

export async function setLang(lang) {
  setUiLang(lang);                                                        // (first: the screen is drawn again with the new language)
  keep('lang', lang);
  store.set({ lang });
  const tts = store.get().models.tts;
  const voice = voicesFor(tts.engine, lang).some(([v]) => v === tts.voice) ? tts.voice : firstVoice(tts.engine, lang);
  const wasThere = tts.status === 'ready' || tts.status === 'loading';
  await chooseModel('tts', { voice });
  setRobot({ sounds: { status: store.get().robot.files.length ? 'missing' : 'unknown', text: '' } });
  refreshSoundsStatus();
  if (wasThere && voice) await loadModel('tts');                          // the new language's voice, at once (the robot then gets its phrases)
}

// ---- the robot ----------------------------------------------------------------------------------------------------------------------

const soundSeconds = {};                                                  // key -> seconds, known for the sounds stored by this page in this session
let unlisten = null;

function refreshSoundsStatus() {
  const r = store.get().robot;
  if (r.status !== 'on') return setRobot({ sounds: { status: 'unknown', text: '' } });
  const have = new Set(r.files.map((f) => f.name));
  const missing = storedPlan(store.get().lang).filter((p) => !have.has(p.name));
  if (!missing.length) return setRobot({ sounds: { status: 'ready', text: t('Les trois phrases sont sur le robot.') } });
  const outdated = missing.some((p) => [...have].some((name) => isPhrase(name) && name.startsWith(`vc_${p.key}`)));     // another wording is there
  setRobot({ sounds: { status: 'missing', outdated, text: outdated ? t('Le robot garde d’anciennes phrases : enregistre-les à nouveau.') : t('Il manque sur le robot : {list}.', { list: missing.map((p) => t('« {text} »', { text: p.text })).join(', ') }) } });
}

export async function refreshStored() {
  try { setRobot({ files: await robot.listStored() }); } catch (e) { setRobot({ error: String(e?.message || e) }); }
  refreshSoundsStatus();
}

export async function connectToRobot() {
  setRobot({ status: 'connecting', error: null });
  try {
    const name = await robot.connectRobot();
    const details = await robot.readDetails();                    // (before "on": nothing is sent to the robot while its sensors talk)
    unlisten?.();
    unlisten = robot.onRobotLink(({ up, manual, name: n }) => setRobot(up ? { status: 'on', name: n, error: null } : { status: 'lost', error: manual ? later('La liaison est perdue : connecte à nouveau.') : later('La liaison est perdue, la page essaie de la retrouver…') }));
    setRobot({ status: 'on', name, ...details });
    await refreshStored();
    phrases.check();
  } catch (e) {
    setRobot({ status: 'off', error: String(e?.message || e) });
  }
}

export async function disconnectFromRobot() {
  try { await robot.disconnectRobot(); } catch { /* already gone */ }
  unlisten?.(); unlisten = null;
  setRobot({ status: 'off', name: null, firmware: null, battery: null, files: [], sounds: { status: 'unknown', text: '' } });
}

export const stopTheRobot = async () => { try { await robot.stopRobot(); } catch (e) { setRobot({ error: String(e?.message || e) }); } };

// The three phrases are made by the Mouth and stored on the robot (they are played from its own storage: no voice to make, no file to send).
const phrases = createPhraseKeeper({
  needed: () => !!handles.tts && store.get().robot.status === 'on' && store.get().robot.sounds.status === 'missing',
  idle: () => engine.idle(),
  write: writePhrases,
});
export const storeSounds = () => phrases.store();

async function writePhrases() {
  if (!handles.tts) return setRobot({ sounds: { status: 'missing', text: t('Charge d’abord la synthèse vocale.') } });
  if (store.get().robot.status !== 'on') return setRobot({ sounds: { status: 'unknown', text: t('Connecte d’abord le robot.') } });
  const lang = store.get().lang;
  try {
    for (const item of storedPlan(lang)) {
      setRobot({ sounds: { status: 'storing', text: t('Je fabrique « {text} »…', { text: item.text }) } });
      const made = await runTts(handles.tts, item.text);
      store.set((s) => ({ ...s, counter: addPrepared(s.counter, `${handles.tts.kind}:${handles.tts.voice}`, made) }));
      const mp3 = await encodeForThymio(made.pcm, made.rate, { kbps: 16 });
      const fw = checkFirmwareAudio(mp3);
      if (!fw.ok) throw new Error(t('Le robot refuserait ce fichier son : {why}', { why: fw.detail }));
      await robot.storeSound(item.name, mp3, (pct) => setRobot({ sounds: { status: 'storing', text: t('J’envoie « {text} » ({size} Ko)… {pct} %', { text: item.text, size: num(mp3.length / 1000, { digits: 1, min: 1 }), pct: Math.round(pct) }) } }));
      soundSeconds[item.key] = made.seconds;
    }
    await refreshStored();
  } catch (e) {
    setRobot({ sounds: { status: 'missing', failed: true, text: t('Les phrases n’ont pas pu être enregistrées : {why}', { why: String(e?.message || e) }) } });
  }
}

export async function deleteOldSounds() {
  const keep = new Set(storedPlan(store.get().lang).map((p) => p.name));
  for (const f of store.get().robot.files) if (f.mine && !keep.has(f.name)) await robot.deleteStored(f.name);
  await refreshStored();
}

// ---- what the chain needs ------------------------------------------------------------------------------------------------------------

let localAudio = null;
const speaker = {
  play(mp3, seconds) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([mp3], { type: 'audio/mpeg' }));
      const a = new Audio(url);
      localAudio = a;
      const done = () => { URL.revokeObjectURL(url); resolve(); };
      a.onended = done;
      a.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('L’ordinateur n’a pas pu jouer la réponse.'))); };
      a.play().catch((e) => { URL.revokeObjectURL(url); reject(e); });
      setTimeout(done, seconds * 1000 + 5000);
    });
  },
};

const earsApi = {
  mute() { clearTimeout(earsBack); ears?.mute(); },
  // the Ears come back a moment after the last sound: the end of a sound is also its echo in the room
  unmute() { clearTimeout(earsBack); earsBack = setTimeout(() => { if (!held) ears?.unmute(); }, 400); },
};

function getServices() {
  if (!handles.stt || !handles.llm || !handles.tts) return null;
  const r = store.get().robot;
  const stored = new Set(r.files.map((f) => f.name));
  const llm = handles.llm, tts = handles.tts;
  const live = r.status === 'on';
  return {
    llm: { label: llm.label, device: llm.device, run: (text, o) => runLlm(llm, text, { lang: store.get().lang, ...o }) },
    tts: { label: `${tts.kind}:${tts.voice}`, device: tts.device, run: (text) => runTts(tts, text) },
    encode: (pcm, rate) => encodeForThymio(pcm, rate, { kbps: 16 }),
    robot: live ? {
      has: (name) => stored.has(name),
      secondsOf: (key) => soundSeconds[key] ?? 2.5,
      playStored: (name, seconds) => robot.playStored(name, seconds),
      runUserScript: (code, options) => {
        const run = robot.runUserScript(code, options);
        const bytes = robot.lastScriptBytes();
        setTeam({ lastScript: { bytes, lines: code.trim().split('\n').length } });
        return run.then((a) => ({ ...a, bytes }));
      },
      sendAndPlay: robot.sendAndPlay,
      stop: robot.stopRobot,
    } : null,
    speaker,
    ears: earsApi,
  };
}

// ---- the engine ----------------------------------------------------------------------------------------------------------------------

const itemOf = (sentence, text, decision, source) => ({
  id: sentence.id, at: Date.now(), text, decision, source,
  seconds: sentence.spans[0]?.outputs?.seconds ?? null,
  result: null, error: null, spans: [],
});
const spansOf = (sentence) => sentence.spans.map((x) => ({ number: x.number, station: x.station, name: x.name, device: x.device, model: x.model, status: x.status, ms: x.end != null && x.start != null ? x.end - x.start : null, error: x.error }));
const patchItem = (id, patch) => store.set((s) => ({ ...s, sentences: s.sentences.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));

const engine = createEngine({
  trace,
  getStt: () => handles.stt,
  getLang: () => store.get().lang,
  getServices,
  onSentence: ({ sentence, text, decision, source }) => {
    const existing = store.get().sentences.find((x) => x.id === sentence.id);
    if (existing) patchItem(sentence.id, { text, decision, spans: spansOf(sentence) });
    else store.set((s) => ({ ...s, sentences: recent([{ ...itemOf(sentence, text, decision, source), spans: spansOf(sentence) }, ...s.sentences]) }));
  },
  onResult: ({ sentence, result, error }) => patchItem(sentence.id, { result: result ?? null, error: error ?? null, spans: spansOf(sentence) }),
  onDropped: (info, why, busyWith, typed) => store.set((s) => ({
    ...s,
    sentences: recent([{
      id: `d${Date.now()}${Math.random()}`, at: Date.now(), text: typed ?? '',
      decision: { type: why === 'busy' ? 'busy' : 'error', text: why === 'busy' ? '' : later('Une phrase de {s} s n’a pas été lue : trop de phrases attendaient.', { s: info.seconds }), busyWith },
      seconds: info.seconds, source: info.source, result: null, error: null, spans: [],
    }, ...s.sentences]),
  })),
  onPhase: (phase) => store.set((s) => ({ ...s, phase, live: phase ? s.live : '' })),
  onLive: ({ text }) => store.set((s) => ({ ...s, live: text })),
  getGraceMs: () => store.get().settings.afterNameMs,
  whenFree: () => phrases.writing,
  onCalled: (on) => store.set((s) => ({ ...s, called: on })),
});
engine.onBusy(({ waiting }) => store.set({ waiting }));

// the page shows what is on the spans while the sentence is being handled (the list refreshes when a span starts or ends)
trace.on((type, payload) => {
  if (type === 'sentence') {
    if (stepper.on) hold();
  }
  if (type === 'sentence-end') {
    store.set((s) => ({ ...s, counter: addSentence(counted(s.counter), payload) }));
    const kept = recent([...trace.sentences].reverse(), { always: (x) => x.endedAt == null }).reverse();
    trace.sentences.splice(0, trace.sentences.length, ...kept);
    if (trace.sentences.every((x) => x.endedAt != null)) release();
  }
  store.set((s) => ({ ...s, tick: s.tick + 1 }));
  if (type === 'start' || type === 'end') {
    const sid = payload.sentence;
    const sentence = trace.sentences.find((x) => x.id === sid);
    if (sentence && store.get().sentences.some((x) => x.id === sid)) patchItem(sid, { spans: spansOf(sentence) });
  }
});

let lastMeter = 0;
let frames = 0;                                              // pieces of sound the detector has looked at (for the counter)
const counted = (counter) => ({ ...counter, frames });
export function resetCounter() {
  frames = 0;
  store.set((s) => ({ ...s, counter: emptyCount() }));
}

const onFrame = ({ speech, rms }) => {
  frames++;
  const now = performance.now();
  if (now - lastMeter < 60) return;                          // the meter is drawn about 16 times a second
  lastMeter = now;
  store.set((s) => ({ ...s, meter: { ...s.meter, speech, rms }, counter: counted(s.counter) }));
};

async function openEars(stream = null) {
  if (ears) await ears.destroy().catch(() => {});
  ears = null;
  store.set((s) => ({ ...s, ears: { status: 'loading', error: null } }));
  const done = probe.setOwner('ears');
  const wasmBefore = probe.wasmBytes();
  const t0 = performance.now();
  try {
    const { afterNameMs, ...earsSettings } = store.get().settings;       // afterNameMs is not for the voice detector
    ears = await createEars({
      settings: earsSettings,
      stream,
      onFrame,
      onSpeechStart: () => store.set((s) => ({ ...s, meter: { ...s.meter, speaking: true } })),
      onMisfire: () => store.set((s) => ({ ...s, meter: { ...s.meter, speaking: false } })),
      onSentence: (info) => { store.set((s) => ({ ...s, meter: { ...s.meter, speaking: false } })); engine.submit(info); },
    });
    if (!store.get().team.ears) setTeam({ ears: { loadMs: performance.now() - t0, wasmBytes: probe.wasmBytes() - wasmBefore } });
    return ears;
  } catch (e) {
    store.set((s) => ({ ...s, ears: { status: 'error', error: String(e?.message || e) } }));
    throw e;
  } finally { done(); }
}

const SILENT_AFTER_MS = 3000;
const earsFailed = (error) => store.set((s) => ({ ...s, ears: { status: 'error', error } }));

// Only one copy of the app listens: two of them (two tabs) would both answer, one with the robot's voice and one with the computer's.
const others = typeof BroadcastChannel === 'function' ? new BroadcastChannel('thymio-assistant') : null;
if (others) others.onmessage = (e) => { if (e.data === 'listening' && ears) stopListening(); };

export async function listen() {
  others?.postMessage('listening');
  await openEars();
  const mine = ears;
  try {
    await mine.start();
  } catch (e) {                                                  // no microphone, or the page may not use it
    earsFailed(later('Le micro ne peut pas être utilisé : {why}', { why: String(e?.message || e) }));
    return;
  }
  store.set((s) => ({ ...s, ears: { status: 'on', error: null } }));
  setTimeout(() => {                                             // (not silently "listening" to nothing)
    if (ears === mine && !mine.muted && !mine.frames) earsFailed(later('Aucun son n’arrive du micro. Vérifie l’entrée son de l’ordinateur, puis appuie à nouveau sur le micro.'));
  }, SILENT_AFTER_MS);
}

export async function stopListening() {
  clearTimeout(earsBack);
  if (ears) await ears.destroy().catch(() => {});
  ears = null;
  store.set((s) => ({ ...s, ears: { status: 'off', error: null }, meter: { speech: 0, rms: 0, speaking: false } }));
}

// A sentence typed instead of spoken: it goes through the name check and the chain like any other.
export const sayTyped = (text) => engine.submitText(String(text ?? '').trim());

// ---- recordings, for trying and teaching without a microphone ----------------------------------------------------------------------

export async function decodeTo16k(arrayBuffer) {
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buf = await ctx.decodeAudioData(arrayBuffer.slice(0));
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * SAMPLE_RATE), SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0);
}

// a recording given to the detector faster than real time
export async function feedAudio(audio) {
  const own = !ears;
  if (own) await openEars();
  engine.setLimit(Infinity);
  try { await ears.feed(audio); await engine.idle(); } finally { engine.setLimit(null); }
  if (own) { await ears.destroy().catch(() => {}); ears = null; store.set((s) => ({ ...s, ears: { status: 'off', error: null } })); }
}

// a recording played as if it came from the microphone, in real time (the whole live path)
export async function playAsMicrophone(audio) {
  const { stream, seconds, close } = await streamFromAudio(audio);
  await openEars(stream);
  await ears.start();
  store.set((s) => ({ ...s, ears: { status: 'on', error: null } }));
  await new Promise((r) => setTimeout(r, seconds * 1000));
  await engine.idle();
  await stopListening();
  close();
}

export const setSettings = (patch) => store.set((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

// the one button: bring the models if they are not there, then listen; press again to stop
export async function start() {
  if (store.get().ears.status === 'on') return stopListening();
  await loadAllModels();
  if (modelsReady()) await listen();
}

// how much would still be downloaded to bring the three models (bytes; 0 = all are on the disk or loaded)
export function missingBytes(s = store.get()) {
  if (!s.team.items) return 0;
  const dev = s.env?.gpu ? 'webgpu' : 'wasm';
  let sum = 0;
  for (const k of ['stt', 'llm', 'tts']) {
    const name = modelName(k, s.models[k]);
    if (s.models[k].status === 'ready' || s.team.items.some((i) => i.module === k && i.model === name)) continue;
    const mb = k === 'stt' ? STT_MODELS.find((x) => x.id === name)?.mb[dev] : k === 'llm' ? LLM_MODELS.find((x) => x.id === s.models.llm.id)?.mb?.[dev]
      : TTS_ENGINES.find((e) => e.id === s.models.tts.engine)?.voices[s.lang]?.find(([v]) => v === name)?.[1];
    sum += 1e6 * (mb ?? 0);
  }
  return sum;
}
env.then(() => refreshInventory());                      // (what is on the disk already: the start button says what is missing)

if (typeof window !== 'undefined') window.assistant = { store, trace, loadModel, loadAllModels, chooseModel, listen, stopListening, feedAudio, playAsMicrophone, decodeTo16k, setLang, sayTyped, connectToRobot, storeSounds, modelsReady, setMode, refreshInventory, start, setStepMode, nextStep };

// While developing: a change of the code must never leave an older copy of the app alive beside the new one (it would go on listening and
// answering, and the voice would come out twice). So the whole page is loaded again.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());
