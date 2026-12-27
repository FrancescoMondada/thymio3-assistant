// What happens to a sentence that is for the robot: the Brain writes a program, the Checker reads it, then
//   - a program        -> the robot says "ok" and runs it (one script),
//   - nothing (a question) -> the Brain writes an answer, the Mouth makes it a voice and a small sound file, the robot (or the computer) plays it,
//   - a refusal        -> the robot says it cannot do that.
// While the Brain works the robot says "Je réfléchis" from its own storage. Every step is a span of the trace. The services are given in (see
// assistant.js), so that this whole logic is tested without a model, a robot or a browser (tests/chain.test.js).
import { checkCode, extractCode, fixColours, fixTurnDirections, watchCondition, takeSays, withSays, breakAfterSay, hasAction, movesOrShows, readsSensors, loneReading } from './pyscript.js';
import { saidText, YES_NO } from './said.js';
import { spokenAnswer } from './chat.js';
import { storedName } from './stored.js';
import { checkFirmwareAudio } from './firmware-audio.js';
import { envelope } from './draw.js';
import { t, m, later } from './i18n.js';

export const NO_ROBOT = m('Aucun robot n’est connecté : le programme n’a pas été exécuté.');

// The program the model wrote, checked, with the direction of its turns set from the sentence (a small model inverts left and right), a lone
// "if" on a sensor turned into a loop that watches when the sentence says "if/when", its sentences (say) kept on the page.
export function programFor(text, sentence, lang = 'fr') {
  const written = extractCode(text);
  const colours = fixColours(written);                                 // (first: a colour in the child's language is not plain ASCII)
  const says = takeSays(colours.code);                                 // (and so are the sentences to be said)
  const prog = checkCode(says.code);
  prog.texts = says.texts;
  for (const problem of says.problems) { prog.ok = false; prog.problems.push(problem); }
  for (const name of colours.unknown) { prog.ok = false; prog.problems.push(`the robot cannot tell the colour "${name}"`); }
  prog.modelCode = written;
  prog.fixes = [...colours.changes];
  prog.watched = false;
  if (prog.ok && !prog.empty) {
    // "edge()" alone asks and forgets the answer: say yes or no
    const asked = loneReading(prog.code);
    if (asked) { prog.texts = YES_NO[lang] ?? YES_NO.en; prog.code = `if ${asked}:\n    say(0)\nelse:\n    say(1)`; prog.fixes.push({ from: asked, to: 'yes / no' }); }
    // only words, nothing read and nothing done: it is talk, so it is answered as a question (with the robot's facts)
    else if (prog.texts.length && !hasAction(prog.code) && !readsSensors(prog.code)) { prog.empty = true; prog.code = ''; }
  }
  if (prog.ok && !prog.empty) {
    const f = fixTurnDirections(prog.code, sentence); prog.code = f.code; prog.fixes.push(...f.changes);
    // ("dis-moi si tu vois..." with a sentence for yes AND for no is a question about now, not a thing to watch for)
    const answersBoth = prog.texts.length && /^\s*else\s*:/m.test(prog.code);
    const w = answersBoth ? { changed: false } : watchCondition(prog.code, sentence);
    if (w.changed && checkCode(w.code).ok) { prog.code = w.code; prog.watched = true; }
    prog.code = breakAfterSay(prog.code);
  }
  prog.shown = withSays(prog.code, prog.texts);
  prog.question = prog.ok && !prog.empty && prog.texts.length + (/\bsay_colour\(/.test(prog.code) ? 1 : 0) > 0 && !movesOrShows(prog.code) && !prog.watched;   // it only reads and tells: no "I am on it" first
  return prog;
}

// services: {
//   llm:   { label, device, run(text, { mode, onToken }) },        tts: { label, device, run(text) -> { pcm, rate, seconds } },
//   encode(pcm, rate) -> Uint8Array (the MP3),
//   robot: null | { has(fileName), secondsOf(key), playStored(name, seconds), runUserScript(code, { sound, onStart }), sendAndPlay(mp3, seconds, opts), stop() },
//   speaker: { play(mp3, seconds) },                                 ears: { mute(), unmute() }
// }
// -> { kind: 'program' | 'answer' | 'refused', code, say, problems, notes: [] }   (errors of the models are thrown)
export async function handleCommand({ s, text, lang, services, status = () => {}, live = () => {} }) {
  const { llm, tts, encode, robot, speaker, ears } = services;
  const result = { kind: null, text, code: null, say: null, said: null, problems: [], notes: [] };
  let hushed = 0;
  const hush = () => { if (++hushed === 1) ears?.mute(); };      // the Ears do not listen while a sound plays: they would hear the robot
  const unhush = () => { if (hushed > 0 && --hushed === 0) ears?.unmute(); };
  const has = (key) => !!robot?.has(storedName(key, lang));

  // 1 · the thinking sound, from the robot's storage, at once: the Brain works meanwhile
  const saySound = (key, label) => s.run({ station: 'body', name: label, device: 'robot' }, async (span) => {
    hush();
    try {
      const r = await robot.playStored(storedName(key, lang), robot.secondsOf(key));
      span.outputs = { ackMs: r.ackMs, endMs: r.endMs, error: r.stdout || null };
      if (r.stdout) throw new Error(r.stdout.split('\n').slice(-1)[0]);
    } finally { unhush(); }
  }).catch((e) => { result.notes.push(later('Le robot n’a pas pu jouer son son : {why}', { why: e.message })); });
  let thinking = Promise.resolve();
  if (has('think')) thinking = saySound('think', 'say-thinking');

  // the Mouth makes the words a sound file, and the robot (or the computer) plays it
  async function speakAloud(words) {
    status('voice');
    const voice = await s.run({ station: 'mouth', name: 'voice', device: tts.device, model: tts.label }, async (span) => {
      span.inputs = { text: words };
      const made = await tts.run(words);
      span.outputs = { seconds: made.seconds, rate: made.rate, samples: made.pcm.length, wave: envelope(made.pcm) };
      return made;
    });
    const mp3 = await s.run({ station: 'mouth', name: 'mp3', device: 'cpu' }, async (span) => {
      const file = await encode(voice.pcm, voice.rate);
      const fw = checkFirmwareAudio(file);
      span.outputs = { bytes: file.length, seconds: voice.seconds, pcmBytes: voice.pcm.length * 4, firmwareOk: fw.ok };
      if (!fw.ok) throw new Error(t('Le robot refuserait ce fichier son : {why}', { why: fw.detail }));
      return file;
    });

    status('speaking');
    if (robot) {
      let send = await s.begin({ station: 'body', name: 'send', device: 'bluetooth' });
      let play = null;
      try {
        const r = await robot.sendAndPlay(mp3, voice.seconds, {
          onSent: ({ uploadMs }) => { send.end({ outputs: { bytes: mp3.length, uploadMs } }); },
          beforePlay: async () => { await thinking; play = await s.begin({ station: 'body', name: 'play', device: 'robot' }); hush(); },
        });
        play?.end({ outputs: { playTotalMs: r.playTotalMs, startOverheadMs: r.startOverheadMs, ended: r.ended, retried: r.playRetried } });
        if (r.firstPlayError) result.notes.push(later('Le robot a refusé le son une fois ({why}) et l’a joué au deuxième essai.', { why: r.firstPlayError }));
      } catch (e) {
        send.fail(e); play?.fail(e);
        throw e;
      } finally { if (play) unhush(); }
    } else {
      await s.run({ station: 'body', name: 'play', device: 'speaker' }, async (span) => {
        hush();
        try { await speaker.play(mp3, voice.seconds); span.outputs = { seconds: voice.seconds }; } finally { unhush(); }
      });
    }
  }

  try {
    // 2 · the Brain writes a program (an empty program means "this is a question")
    status('writing');
    const l = await s.run({ station: 'brain', name: 'write', device: llm.device, model: llm.label }, async (span) => {
      span.inputs = { text };
      const r = await llm.run(text, { mode: 'script', onToken: (t) => live({ station: 'brain', name: 'write', text: t }) });
      span.outputs = { raw: r.text, pieces: r.pieces, tokens: r.tokens, promptTokens: r.promptTokens, ttftMs: r.ttftMs, tokPerS: r.tokPerS };
      return r;
    });

    // 3 · the Checker reads it
    status('checking');
    const prog = await s.run({ station: 'checker', name: 'check', device: 'cpu' }, async (span) => {
      const p = programFor(l.text, text, lang);
      span.inputs = { raw: l.text };
      span.outputs = { ok: p.ok, empty: p.empty, problems: p.problems, fixes: p.fixes, watched: p.watched, code: p.shown, modelCode: p.modelCode };
      return p;
    });
    result.code = prog.shown;
    result.problems = prog.problems ?? [];

    if (!prog.ok) {
      result.kind = 'refused';
      if (has('sorry')) { await thinking; await saySound('sorry', 'say-sorry'); }
      return result;
    }

    if (prog.empty) {
      // 4 · a question: the answer
      result.kind = 'answer';
      status('answering');
      const spoken = await s.run({ station: 'brain', name: 'answer', device: llm.device, model: llm.label }, async (span) => {
        span.inputs = { text };
        const r = await llm.run(text, { mode: 'chat', onToken: (t) => live({ station: 'brain', name: 'answer', text: t }) });
        const sp = spokenAnswer(r.text, lang);
        span.outputs = { raw: r.text, pieces: r.pieces, say: sp.text, fallback: sp.fallback, tokens: r.tokens, promptTokens: r.promptTokens, ttftMs: r.ttftMs, tokPerS: r.tokPerS };
        return sp;
      });
      result.say = spoken.text;

      await speakAloud(spoken.text);
      return result;
    }

    // 5 · a program: the robot says "ok" (not for a question) and runs it; then what the program wants said is said
    result.kind = 'program';
    if (!robot) { result.notRun = true; result.notes.push(later(NO_ROBOT)); return result; }
    status('acting');
    await thinking;
    const okSound = !prog.question && has('ok') ? storedName('ok', lang) : null;
    let toSay = '', heardAll = false;
    const upload = await s.begin({ station: 'body', name: 'upload', device: 'bluetooth' });     // the program goes to the robot
    let run = null;
    let soundDone = !okSound;
    if (okSound) hush();
    const endSound = () => { if (!soundDone) { soundDone = true; unhush(); } };
    try {
      const expectedMs = okSound ? Math.round(robot.secondsOf('ok') * 1000) : 0;
      const a = await robot.runUserScript(prog.code, { sound: okSound, soundMs: expectedMs, onStart: endSound });
      upload.end({ outputs: { bytes: a.bytes ?? null, uploadMs: a.ackMs } });
      run = await s.begin({ station: 'body', name: 'run', device: 'robot', follows: true });
      const r = await a.done;
      endSound();
      if (r.timedOut) await robot.stop();
      const raw = String(r.stdout ?? '');
      const heard = /vc:sound (-?\d+) (True|False)/.exec(raw);                 // what the robot measured while it played its "ok"
      const soundMs = heard ? Number(heard[1]) : null;
      if (okSound && soundMs !== null && expectedMs > 0 && soundMs < expectedMs * 0.5) result.notes.push(later('La phrase « d’accord » du robot n’a duré que {got} s au lieu de {expected} s environ : elle a sans doute été coupée.', { got: soundMs / 1000, expected: expectedMs / 1000 }));
      const out = raw.replace(/vc:(go|end)\s*/g, '').replace(/vc:sound -?\d+ (True|False)\s*/g, '').replace(/vc:told [\w,]+\s*/g, '').replace(/vc:fin\s*/g, '').trim();
      toSay = saidText(raw, prog.texts, lang);
      heardAll = /vc:fin/.test(raw);
      if (/Traceback|Error/.test(out)) result.notes.push(later('Le robot a arrêté le programme : {why}', { why: out.split('\n').slice(-1)[0] }));
      if (r.timedOut) result.notes.push(later('Le programme ne s’arrêtait pas tout seul : le robot a été arrêté.'));
      run.end({ outputs: { ackMs: a.ackMs, endMs: r.endMs, stdout: out, timedOut: r.timedOut, soundMs, soundExpectedMs: expectedMs || null } });
    } catch (e) {
      endSound();
      upload.fail(e);                  // (nothing happens to the one that had already ended)
      run?.fail(e);
      throw e;
    }
    const talks = prog.texts.length > 0 || /\bsay_colour\(/.test(prog.code);
    if (toSay) { result.said = toSay; await speakAloud(toSay); }
    else if (talks) result.notes.push(heardAll ? later('Le programme n’avait rien à dire.') : later('Les dernières lignes du robot ne sont pas arrivées jusqu’à la page.'));
    return result;
  } finally {
    await thinking;          // (the Ears are listening again only when the last sound is over)
  }
}
