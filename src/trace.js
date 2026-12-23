// The trace: every operation the assistant does is a SPAN, written here by the one place that runs it.
//
//   span = { id, sentence, number, station, name, device, start, end, waitedMs, status, error, bytes, ops, inputs, outputs, note, model }
//
// - The assistant view ignores almost all of it. The transparent views ARE the trace: live (the spans arrive as they happen), or replayed
//   later from what was recorded. Building the engine on this first means nothing has to be added to it afterwards.
// - Before each span the engine calls the GATE. Normally there is none (nothing waits); in step mode the page sets one that waits for the
//   child to press "Next". The time spent at the gate is recorded (`waitedMs`) and is NOT counted in the span's own duration.
// - Times are in milliseconds on the page's clock (performance.now()); the clock is a parameter so the logic is tested without waiting.

export function createTrace({ now = () => performance.now() } = {}) {
  const sentences = [];                                  // { id, label, startedAt, endedAt, spans: [] }
  const listeners = new Set();
  let nextSpanId = 1;
  let nextSentenceId = 1;
  let gate = null;                                       // async (spec, sentence) => void

  const emit = (type, payload) => { for (const l of listeners) { try { l(type, payload); } catch { /* a listener must never stop the engine */ } } };

  function sentence(label = '') {
    const s = { id: nextSentenceId++, label, startedAt: now(), endedAt: null, spans: [] };
    sentences.push(s);
    emit('sentence', s);
    const api = {
      data: s,
      end() { s.endedAt = now(); emit('sentence-end', s); },
      // An operation that was measured elsewhere (the voice detector cut the sentence, the robot said it started): written as it is.
      record(spec, { start, end, ...rest }) {
        const span = {
          id: nextSpanId++, sentence: s.id, number: s.spans.length + 1,
          station: spec.station, name: spec.name, device: spec.device ?? null, model: spec.model ?? null, note: spec.note ?? null,
          start, end, waitedMs: 0, status: 'done', error: null, bytes: null, ops: null, inputs: null, outputs: null, ...rest,
        };
        s.spans.push(span);
        emit('waiting', span); emit('start', span); emit('end', span);
        return span;
      },
      // Open an operation that is closed from somewhere else (a call that reports "sent" and then "played" in two steps). Waits at the gate like run().
      // -> { span, end(patch), fail(error) }; end() and fail() may be called once.
      async begin(spec) {
        const span = {
          id: nextSpanId++, sentence: s.id, number: s.spans.length + 1,
          station: spec.station, name: spec.name, device: spec.device ?? null, model: spec.model ?? null, note: spec.note ?? null,
          start: null, end: null, waitedMs: 0, status: 'waiting', error: null, bytes: null, ops: null, inputs: null, outputs: null,
        };
        s.spans.push(span);
        emit('waiting', span);
        if (gate && !spec.follows) {                          // (`follows`: it has already started by itself, nothing to wait for)
          const t = now();
          await gate(spec, span);
          span.waitedMs = now() - t;
        }
        span.start = now();
        span.status = 'running';
        emit('start', span);
        const close = (status, patch) => {
          if (span.status !== 'running') return span;
          Object.assign(span, patch, { end: now(), status });
          emit('end', span);
          return span;
        };
        return {
          span,
          end: (patch = {}) => close('done', patch),
          fail: (e, patch = {}) => close('error', { ...patch, error: String(e?.message || e) }),
        };
      },
      // Run one operation. `spec`: { station, name, device, model?, note? }. `fn(span)` may fill span.bytes / ops / inputs / outputs / note and returns the result.
      async run(spec, fn) {
        const h = await api.begin(spec);
        try {
          const result = await fn(h.span);
          h.end();
          return result;
        } catch (e) {
          h.fail(e);
          throw e;
        }
      },
    };
    return api;
  }

  return {
    sentence,
    sentences,
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    // `fn` is async (spec, span) => void, or null for "nothing waits"
    setGate(fn) { gate = fn; },
    get gated() { return gate != null; },
    // what was recorded, as plain data (to download, or to replay later)
    export() { return JSON.parse(JSON.stringify(sentences)); },
    clear() { sentences.length = 0; emit('clear'); },
  };
}

// ---- what is kept -------------------------------------------------------------------------------------------------------------------
// An attempt is a sentence that was for the robot. The others (noise, talk without the name) are counted apart, so that a noisy room never
// pushes an attempt out of the history.
export const isAttempt = (sentence) => ['command', 'name-only', 'error'].includes(sentence.decision?.type);
export function recent(newestFirst, { attempts = 20, others = 10, always = () => false } = {}) {
  let a = 0, o = 0;
  return newestFirst.filter((x) => always(x) || (isAttempt(x) ? ++a <= attempts : ++o <= others));
}

// ---- reading a recorded sentence (used by the views and the replay) -------------------------------------------------------------

export const durationMs = (span) => (span.end != null && span.start != null ? span.end - span.start : null);

// the spans in the order they started (the order of the journey)
export const ordered = (sentence) => [...sentence.spans].filter((s) => s.start != null).sort((a, b) => a.start - b.start || a.id - b.id);

// the spans running at time `t` (time on the page's clock)
export const activeAt = (sentence, t) => ordered(sentence).filter((s) => s.start <= t && (s.end == null || t < s.end));

// when the sentence began (the first span) and ended (the last span), ignoring the time spent at the gate
export function extent(sentence) {
  const sp = ordered(sentence);
  if (!sp.length) return null;
  return { start: sp[0].start, end: Math.max(...sp.map((s) => s.end ?? s.start)) };
}

// the time of a sentence that is really spent working: from its first operation to its last, minus the time spent waiting at the gate for the
// Next button in between (the wait of the very first operation comes before the sentence starts and is not in the extent at all)
export const workedMs = (sentence) => {
  const e = extent(sentence);
  if (!e) return 0;
  let waited = 0;
  for (const s of sentence.spans) {
    if (!s.waitedMs || s.start == null) continue;
    const from = Math.max(e.start, s.start - s.waitedMs), to = Math.min(e.end, s.start);
    if (to > from) waited += to - from;
  }
  return Math.max(0, e.end - e.start - waited);
};
