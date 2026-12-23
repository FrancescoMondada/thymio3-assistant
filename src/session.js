// What to do with each sentence heard, once it has been turned into text.
//
// The rule is simple, because the child is asked to speak in ONE sentence that begins with the name:
//   - "Thymio, avance de dix centimètres"  -> a command
//   - "Thymio" alone (nothing after it)     -> the robot was called but given nothing to do: nothing happens (the page says so)
//   - anything else                         -> not for the robot: ignored (a classroom talks all the time)
//
// No answer is ever delayed by a window: a sentence that is complete is handled as soon as it ends. The only thing kept from one sentence to
// the next is this: when the child said "Thymio" and then paused (the voice detector cut the sound in two), the sentence that follows within a
// few seconds is the order. Nothing was to be done after "Thymio" alone, so waiting for the order costs nothing. A sentence said later
// than that can never become an order by accident.
import { findWake } from './wake.js';

// -> { type: 'command' | 'name-only' | 'ignore', text, heardName }
export function decide(text) {
  const t = String(text ?? '').trim();
  const wake = findWake(t);
  if (!wake.found) return { type: 'ignore', text: t, heardName: null };
  if (!wake.command || !/\p{L}/u.test(wake.command)) return { type: 'name-only', text: '', heardName: wake.name };
  return { type: 'command', text: wake.command, heardName: wake.name };
}

// The pause after "Thymio" alone. `state` is what was kept from the sentence before ({ endedAt }, or null), `at` the times of this sentence
// ({ start, end }, ms, where the voice itself begins and ends), `graceMs` the longest silence allowed (0 = no pause allowed).
// -> { decision, state }: the decision, possibly turned into a command, and what to keep for the next sentence.
export function followUp(decision, state, at, graceMs) {
  if (!(graceMs > 0)) return { decision, state: null };
  if (decision.type === 'name-only') return { decision, state: { endedAt: at.end } };
  if (decision.type === 'ignore' && state && /\p{L}/u.test(decision.text)) {
    const gapMs = at.start - state.endedAt;
    if (gapMs <= graceMs) return { decision: { type: 'command', text: decision.text, heardName: null, joined: true, gapMs: Math.max(0, Math.round(gapMs)) }, state: null };
  }
  return { decision, state: null };
}
