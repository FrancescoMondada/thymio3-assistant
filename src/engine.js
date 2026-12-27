// A sentence, from the voice detector to the robot, as spans in the trace:
//   Ears · cut        the detector cut the sentence out of the sound (measured by the Ears, written as it is)
//   Reader · read     Whisper turns the sound into words
//   Name check · check  does it begin with "Thymio"? (command / name-only / ignore)
//   then, for a command, chain.js: Brain, Checker, Mouth, Body.
// One thing at a time: while a command is being handled, a new sentence is NOT handled (it is shown as "busy"). Sentences are read one after the
// other (a short queue; beyond it the sentence is dropped and shown); a command is handled apart from that reading chain, so the next sentence can
// be read meanwhile, and is then found busy.
import { runStt } from './stt.js';
import { decide, followUp } from './session.js';
import { handleCommand } from './chain.js';
import { envelope } from './draw.js';
import { later } from './i18n.js';

export function createEngine({ trace, getStt, getLang, getServices, onSentence, onResult, onDropped, onPhase, onLive, onCalled, getGraceMs = () => 3000, whenFree = () => null, maxQueue = 3, readSpeech = runStt }) {
  let chain = Promise.resolve();
  let waiting = 0;
  let limit = maxQueue;
  let handling = null;                                   // { id, text } while a command is being handled
  let called = null;                                     // after "Thymio" alone: { endedAt }, kept for the next sentence only
  let calledTimer = null;
  // the state is only replaced by the next sentence (its own time decides); the timer only turns the page's "waiting for the order" off
  const setCalled = (state, remainingMs = 0) => {
    called = state;
    clearTimeout(calledTimer);
    if (state) calledTimer = setTimeout(() => onCalled?.(false), Math.max(500, remainingMs));
    onCalled?.(!!state);
  };
  const listeners = new Set();
  const emitBusy = () => { for (const l of listeners) l({ waiting, handling }); };

  const give = (s, extra) => { s.data.decision = extra.decision; onSentence?.({ sentence: s.data, text: extra.text, decision: extra.decision, source: extra.source }); };

  // after the words are known: the name check, then (for a command) the chain
  // `at`: where the voice itself begins and ends ({ start, end }, in the clock of the Ears), to measure the pause after the name
  async function afterWords(s, text, source, at) {
    const lang = getLang();
    let decision = await s.run({ station: 'name', name: 'check', device: 'cpu' }, async (span) => {
      const grace = getGraceMs();
      const r = followUp(decide(text), called, at, grace);
      span.inputs = { text, graceMs: grace };
      span.outputs = r.decision;
      if (r.decision.joined) span.note = `The order came ${(r.decision.gapMs / 1000).toFixed(1)} s after the name alone: it is taken as the order.`;
      if (r.state || called) setCalled(r.state, r.state ? grace - (source === 'microphone' ? performance.now() - at.end : 0) : 0);
      return r.decision;
    });
    s.data.label = text;
    if (decision.type === 'command' && handling) decision = { ...decision, type: 'busy', busyWith: handling.text };
    give(s, { text, decision, source });
    if (decision.type !== 'command') { s.end(); return; }

    const wait = whenFree();                             // (the robot is receiving its phrases)
    if (wait) {
      onPhase?.('preparing');
      await wait.catch(() => {});
      if (handling) { give(s, { text, decision: { ...decision, type: 'busy', busyWith: handling.text }, source }); s.end(); return; }
    }

    const services = getServices();
    if (!services) { const d = { type: 'error', text: later('Les modèles ne sont pas chargés.') }; give(s, { text, decision: d, source }); s.end(); return; }
    handling = { id: s.data.id, text: decision.text };
    emitBusy();
    onPhase?.('thinking');
    handleCommand({ s, text: decision.text, lang, services, status: onPhase, live: onLive }).then(
      (result) => onResult?.({ sentence: s.data, result }),
      (e) => onResult?.({ sentence: s.data, error: String(e?.message || e) }),
    ).finally(() => { handling = null; s.end(); onPhase?.(null); emitBusy(); });
  }

  async function process(info) {
    const s = trace.sentence('');
    // the microphone and the detector work together, for as long as the sentence lasts
    const times = { start: info.startedAt, end: info.endedAt, note: 'The length of the sentence, not computing time: the Ears listen all the time.' };
    s.record({ station: 'ears', name: 'capture', device: 'mic' }, { ...times, outputs: { seconds: info.seconds, source: info.source, wave: envelope(info.audio) } });
    s.record({ station: 'ears', name: 'cut', device: 'cpu', model: 'silero-vad-v5' }, { ...times, outputs: { seconds: info.seconds, source: info.source } });
    const stt = getStt();
    if (!stt) { give(s, { text: '', decision: { type: 'error', text: later('La reconnaissance vocale n’est pas chargée.') }, source: info.source }); s.end(); return; }
    try {
      onPhase?.('reading');
      const text = await s.run({ station: 'reader', name: 'read', device: stt.device, model: stt.entry?.id ?? null }, async (span) => {
        span.inputs = { seconds: info.seconds };
        const r = await readSpeech(stt, info.audio.length > 30 * 16000 ? info.audio.subarray(0, 30 * 16000) : info.audio, getLang());
        span.outputs = { text: r.text };
        return r.text;
      });
      if (!handling) onPhase?.(null);
      await afterWords(s, text, info.source, { start: info.voiceStartedAt ?? info.startedAt, end: info.voiceEndedAt ?? info.endedAt });
    } catch (e) {
      give(s, { text: '', decision: { type: 'error', text: String(e?.message || e) }, source: info.source });
      s.end();
      if (!handling) onPhase?.(null);
    }
  }

  return {
    // called by the Ears for every sentence
    submit(info) {
      if (handling) { onDropped?.(info, 'busy', handling.text); return false; }       // busy: not even read
      if (waiting >= limit) { onDropped?.(info, 'queue'); return false; }
      waiting++; emitBusy();
      chain = chain.then(() => process(info)).catch(() => {}).finally(() => { waiting--; emitBusy(); });
      return true;
    },
    // a sentence typed instead of spoken (to try the chain without the microphone): it goes through the name check like any other
    async submitText(text) {
      if (handling) { onDropped?.({ seconds: 0, source: 'typed' }, 'busy', handling.text, text); return false; }
      const s = trace.sentence(text);
      const now = performance.now();
      await afterWords(s, text, 'typed', { start: now, end: now });
      return true;
    },
    get waiting() { return waiting; },
    get busy() { return handling; },
    // a recording given faster than real time must not lose sentences: no limit while it is fed
    setLimit(n) { limit = n ?? maxQueue; },
    onBusy(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    idle: async () => { await chain; while (handling) await new Promise((r) => setTimeout(r, 50)); },
  };
}
