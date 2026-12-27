import { storedName } from '../src/stored.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrace, ordered } from '../src/trace.js';
import { handleCommand, programFor } from '../src/chain.js';
import { now as said } from '../src/i18n.js';

const { fakeServices, sleep } = await import('./fakes.js');

function setup(opts = {}) {
  const { services, calls } = fakeServices(opts);
  const trace = createTrace();
  const s = trace.sentence('x');
  const statuses = [];
  const run = (text = 'Thymio, avance') => handleCommand({ s, text, lang: 'fr', services, status: (x) => statuses.push(x) });
  return { run, calls, s, statuses, names: () => ordered(s.data).map((x) => `${x.station}/${x.name}`) };
}

test('an order: the thinking sound starts at once, the program is checked, the robot says ok and runs it, the Ears are back at the end', async () => {
  const t = setup();
  const r = await t.run();
  assert.equal(r.kind, 'program');
  assert.equal(r.code.trim(), 'forward(10)');
  assert.equal(t.calls[0], 'mute');
  assert.equal(t.calls[1], `say ${storedName('think')}`);                        // before the Brain has finished
  assert.ok(t.calls.indexOf('llm script') > t.calls.indexOf(`say ${storedName('think')}`));
  assert.ok(t.calls.indexOf(`script ${storedName('ok')}`) > t.calls.indexOf(`said ${storedName('think')}`), 'one script at a time: the thinking sound is over first');
  assert.equal(t.calls.at(-1), 'unmute');
  assert.equal(t.calls.filter((c) => c === 'mute').length, t.calls.filter((c) => c === 'unmute').length, 'every mute is undone');
  assert.deepEqual(t.names(), ['body/say-thinking', 'brain/write', 'checker/check', 'body/upload', 'body/run']);
  assert.ok(t.s.data.spans.every((x) => x.status === 'done'));
  assert.deepEqual(t.statuses, ['writing', 'checking', 'acting']);
});

test('the thinking sound and the Brain overlap in time (the child hears the robot while it works)', async () => {
  const t = setup({ thinkMs: 60 });
  await t.run();
  const sp = Object.fromEntries(t.s.data.spans.map((x) => [x.name, x]));
  assert.ok(sp['say-thinking'].start <= sp.write.start + 5);
  assert.ok(sp.write.end < sp['say-thinking'].end, 'the Brain finished while the sound still played');
});

test('a question: the Brain writes nothing, then answers; voice, MP3, sending and playing follow, after the thinking sound', async () => {
  const t = setup({ script: '' });
  const r = await t.run('Thymio, comment tu t\'appelles ?');
  assert.equal(r.kind, 'answer');
  assert.equal(r.say, 'Je suis Thymio.');
  assert.deepEqual(t.names(), ['body/say-thinking', 'brain/write', 'checker/check', 'brain/answer', 'mouth/voice', 'mouth/mp3', 'body/send', 'body/play']);
  assert.ok(t.calls.indexOf('play') > t.calls.indexOf(`said ${storedName('think')}`), 'the answer waits for the thinking sound');
  assert.ok(t.calls.indexOf(`script ${storedName('ok')}`) === -1, 'no program is run');
  assert.equal(t.calls.at(-1), 'unmute');
  const mp3 = t.s.data.spans.find((x) => x.name === 'mp3');
  assert.ok(mp3.outputs.bytes > 500 && mp3.outputs.firmwareOk);
  assert.deepEqual(t.statuses, ['writing', 'checking', 'answering', 'voice', 'speaking']);
});

test('the Ears are muted exactly while the answer plays', async () => {
  const t = setup({ script: '', stored: [] });                 // no stored sounds: only the answer makes a sound
  await t.run('Thymio, qui es-tu ?');
  const i = t.calls.indexOf('mute');
  assert.ok(i > t.calls.indexOf('send') && i < t.calls.indexOf('play'));
  assert.equal(t.calls.at(-1), 'unmute');
});

test('a program the Checker refuses is not run; the robot says it cannot', async () => {
  const t = setup({ script: 'import os\nos.system("x")' });
  const r = await t.run('Thymio, fais n\'importe quoi');
  assert.equal(r.kind, 'refused');
  assert.ok(r.problems.length > 0);
  assert.equal(t.calls.some((c) => c.startsWith('script')), false);
  assert.ok(t.calls.indexOf(`say ${storedName('sorry')}`) > t.calls.indexOf(`said ${storedName('think')}`));
  assert.deepEqual(t.names(), ['body/say-thinking', 'brain/write', 'checker/check', 'body/say-sorry']);
});

test('without a robot: the answer plays on the computer, an order is only shown', async () => {
  const q = setup({ robot: false, script: '' });
  await q.run('Thymio, comment ça va ?');
  assert.ok(q.calls.includes('speaker'));
  assert.deepEqual(q.names(), ['brain/write', 'checker/check', 'brain/answer', 'mouth/voice', 'mouth/mp3', 'body/play']);
  assert.equal(q.s.data.spans.at(-1).device, 'speaker');
  const o = setup({ robot: false });
  const r = await o.run();
  assert.equal(r.kind, 'program');
  assert.match(said(r.notes[0]), /Aucun robot/);
});

test('without the stored sounds the order still runs, just without the spoken parts', async () => {
  const t = setup({ stored: [] });
  const r = await t.run();
  assert.equal(r.kind, 'program');
  assert.ok(t.calls.includes('script null'));
  assert.deepEqual(t.names(), ['brain/write', 'checker/check', 'body/upload', 'body/run']);
});

test('a failing thinking sound never stops the order, and is reported', async () => {
  const t = setup({ thinkFails: true });
  const r = await t.run();
  assert.equal(r.kind, 'program');
  assert.match(said(r.notes[0]), /n’a pas pu jouer son son/);
  assert.equal(t.s.data.spans.find((x) => x.name === 'say-thinking').status, 'error');
  assert.equal(t.calls.at(-1), 'unmute');
});

test('a program that does not end is stopped; a Traceback is reported', async () => {
  const a = setup({ scriptResult: { timedOut: true, endMs: null } });
  const ra = await a.run();
  assert.ok(a.calls.includes('stop'));
  assert.ok(ra.notes.map(said).some((n) => /ne s’arrêtait pas/.test(n)));
  const b = setup({ scriptResult: { stdout: 'vc:go\nTraceback (most recent call last):\nNameError: name \'x\' isn\'t defined' } });
  const rb = await b.run();
  assert.ok(rb.notes.map(said).some((n) => /NameError/.test(n)));
});

test('when the Brain fails, the error is thrown, the span says so, and the Ears come back after the thinking sound', async () => {
  const t = setup({ llmFails: 'GPU lost' });
  await assert.rejects(() => t.run(), /GPU lost/);
  assert.equal(t.s.data.spans.find((x) => x.name === 'write').status, 'error');
  assert.equal(t.calls.at(-1), 'unmute');
  assert.ok(t.calls.indexOf('unmute') > t.calls.indexOf(`said ${storedName('think')}`));
});

test('programFor sets the direction of turns from the sentence and watches a condition', () => {
  const p = programFor('turn(-90)', 'Tourne à gauche');
  assert.equal(p.ok, true);
  assert.match(p.code, /turn\(90\)/);
  assert.ok(p.fixes.length > 0);
  const w = programFor("if obstacle():\n    beep()", "Si tu vois un obstacle, fais un bip");
  assert.equal(w.watched, true);
  assert.match(w.code, /while True/);
});

test('an "ok" sound that the robot measured much shorter than it is: a note says it was probably cut', async () => {
  const t = setup({ scriptResult: { stdout: 'vc:go vc:sound 120 True vc:end' } });
  const r = await t.run('avance de dix centimètres');
  assert.ok(r.notes.map(said).some((n) => /sans doute été coupée/.test(n)), r.notes.map(said).join(' | '));
});

test('an "ok" sound that lasted as long as expected gives no note, and the robot\'s line is not shown', async () => {
  const t = setup();
  const r = await t.run('avance de dix centimètres');
  assert.deepEqual(r.notes, []);
  const span = t.s.data.spans.find((x) => x.name === 'run');
  assert.ok(!/vc:/.test(span.outputs.stdout));
  assert.equal(span.outputs.soundMs, 1500);
});

test('a colour written in French is put in the robot\'s words; an unknown colour refuses the program', () => {
  const p = programFor('while not sees("rouge"):\n    go(200, 200)\nstop()', 'avance jusqu\'à la feuille rouge');
  assert.ok(p.ok, p.problems.join('; '));
  assert.ok(p.code.includes('sees("red")'));
  assert.ok(p.fixes.length > 0);
  const green = programFor('if sees("grün"):\n    stop()', 'wenn du grün siehst, halt');
  assert.ok(green.ok && green.watched && green.code.includes('sees("green")'), green.code);
  const bad = programFor('if sees("marron"):\n    stop()', 'si tu vois du marron');
  assert.equal(bad.ok, false);
  assert.ok(bad.problems.some((x) => x.includes('marron')));
});

// ---- a program that answers -------------------------------------------------------------------------------------------
const edgeProgram = 'if edge():\n    say("Oui, je suis au bord de la table.")\nelse:\n    say("Non, je ne suis pas au bord.")';

test('a question about a sensor: the program runs without "I am on it", and the sentence it chose is voiced and played on the robot', async () => {
  const t = setup({ script: edgeProgram, scriptResult: { stdout: 'vc:go vc:end vc:told 1 vc:fin vc:told 1 vc:fin' } });
  const r = await t.run('est-ce que tu es sur le bord de la table ?');
  assert.equal(r.kind, 'program');
  assert.equal(r.said, 'Non, je ne suis pas au bord.');
  assert.ok(r.code.includes('say("Oui, je suis au bord de la table.")'), r.code);
  assert.ok(t.calls.includes('script null'), 'no ok sound for a question');
  assert.ok(t.calls.indexOf('tts') > t.calls.indexOf('script null'));
  assert.ok(t.calls.includes('play'));
  assert.equal(t.calls.filter((c) => c === 'mute').length, t.calls.filter((c) => c === 'unmute').length);
  assert.ok(t.names().includes('mouth/voice') && t.names().includes('body/play'));
  assert.deepEqual(r.notes, []);
});

test('a program that moves and then says: "I am on it", the move, then the sentence', async () => {
  const t = setup({ script: 'forward(10)\nsay("Je suis arrivé !")', scriptResult: { stdout: 'vc:go vc:told 0 vc:told 0' } });
  const r = await t.run('avance puis dis que tu es arrivé');
  assert.equal(r.said, 'Je suis arrivé !');
  assert.ok(t.calls.includes(`script ${storedName('ok')}`));
  assert.ok(t.calls.includes('play'));
});

test('"edge()" alone (seen on the real robot) becomes a yes or a no', async () => {
  const t = setup({ script: 'edge()', scriptResult: { stdout: 'vc:go vc:told 0 vc:told 0' } });
  const r = await t.run('est-ce que tu es sur le bord de la table ?');
  assert.equal(r.said, 'Oui.');
  assert.ok(r.code.includes('if edge():'), r.code);
});

test('words only, nothing read and nothing done: it is a question for the Brain\'s answer mode, with the facts', async () => {
  const t = setup({ script: 'say("J\'ai 40 capteurs.")' });
  const r = await t.run('tu as combien de capteurs ?');
  assert.equal(r.kind, 'answer');
  assert.ok(t.calls.includes('llm chat'));
  assert.ok(!t.calls.some((c) => c.startsWith('script')));
});

test('a colour seen is said in the language of the child', async () => {
  const t = setup({ script: 'say_colour()', scriptResult: { stdout: 'vc:go vc:told blue vc:told blue' } });
  const r = await t.run('quelle couleur vois-tu ?');
  assert.equal(r.said, 'Je vois du bleu.');
});

test('without a robot the program that would answer is shown, not run', async () => {
  const t = setup({ script: edgeProgram, robot: false });
  const r = await t.run('es-tu au bord ?');
  assert.equal(r.kind, 'program');
  assert.equal(r.said, null);
  assert.ok(said(r.notes[0]).includes('Aucun robot'));
});

test('the sentence of the real robot test: "can you tell me IF you see an obstacle" is a question, not something to watch, with no "I am on it"', async () => {
  const code = 'if obstacle():\n    say("Oui, il y a un obstacle devant moi.")\nelse:\n    say("Non, je ne vois rien devant moi.")';
  const p = programFor(code, 'est-ce que tu peux me dire si tu vois un obstacle devant toi ?');
  assert.equal(p.watched, false);
  assert.equal(p.question, true);
  assert.ok(!p.code.includes('while'), p.code);
});

test('"when you see red, say bravo" is watched, and is an order', () => {
  const p = programFor('if sees("red"):\n    say("Bravo !")', 'quand tu vois du rouge, dis bravo');
  assert.equal(p.watched, true);
  assert.equal(p.question, false);
  assert.ok(p.code.includes('break'), p.code);
});

test('when the robot\'s last lines do not arrive, the page says so', async () => {
  const t = setup({ script: 'say_colour()', scriptResult: { stdout: '' } });
  const r = await t.run('quelle couleur vois-tu ?');
  assert.ok(r.notes.map(said).some((n) => n.includes('pas arrivées')), r.notes.map(said).join(' | '));
});
