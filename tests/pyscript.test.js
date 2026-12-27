// The "Python script" mode: what the page accepts from the model (src/pyscript.js), and the real robot script (src/py/script_mode.py)
// running a program against a simulated robot (tests/script_sim.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractCode, checkCode, buildScript, fixColours, colourName, takeSays, withSays, breakAfterSay, loneReading, scriptMessages, scriptSystemPrompt, matchesExpectation, watchCondition, HELPERS, MAX_LINES } from '../src/pyscript.js';

const here = dirname(fileURLToPath(import.meta.url));
const prelude = readFileSync(join(here, '../src/py/script_mode.py'), 'utf8');
const python = spawnSync('python3', ['-I', '--version']).status === 0;
const dir = mkdtempSync(join(tmpdir(), 'script-sim-'));
let counter = 0;

const ok = (code) => { const c = checkCode(code); assert.deepEqual(c.problems, [], `${code}\n -> ${c.problems.join('; ')}`); assert.ok(c.ok); return c; };
const refused = (code, part) => {
  const c = checkCode(code);
  assert.equal(c.ok, false, `should be refused: ${code}`);
  if (part) assert.ok(c.problems.join(' | ').includes(part), `${c.problems.join(' | ')} should mention "${part}"`);
  return c;
};

// ---- what is accepted ---------------------------------------------------------------------------------------------------
test('programs a child could ask for are accepted', () => {
  ok('forward(10)\nturn(-90)');
  ok('for i in range(4):\n    forward(15)\n    turn(90)');
  ok('leds(16, 0, 0)\nwait(3)');
  ok('while not obstacle():\n    go(200, 200)\nstop()');
  ok('backward(5)');
  ok('n = 3\nfor i in range(n):\n    leds(16, 0, 0)\n    wait(0.5)\n    leds_off()\n    wait(0.5)');
  ok('if obstacle():\n    backward(5)\nelse:\n    forward(5)');
  ok('def square():\n    for i in range(4):\n        forward(10)\n        turn(90)\nsquare()');
  ok('beep(440, 1)\nprint("done")');
  ok('m = thymio.MOTORS()\nm.set_speed(100, 100)\nwait(1)\nm.set_speed(0, 0)');         // the firmware's own API
  ok('p = thymio.PROXIMITY(2)\nwhile p.value() < 2000:\n    go(150, 150)\nstop()');
  ok('while not edge():\n    go(200, 200)\nstop()\nbackward(5)');
  ok('while not on_line():\n    go(200, 200)\nstop()');
  ok('follow_line(10)');
  ok('if edge_left():\n    turn(-90)\nelif edge_right():\n    turn(90)\nelse:\n    forward(10)');
  ok('g = thymio.GROUND(0)\nwhile g.value() > 300:\n    go(150, 150)\nstop()');
});

test('a comment alone is an empty program: nothing to do', () => {
  const c = checkCode('# nothing to do');
  assert.deepEqual([c.ok, c.empty, c.code], [true, true, '']);
  assert.equal(checkCode('').empty, true);
});

test('comments are removed, the common indent too', () => {
  assert.equal(ok('    forward(10)  # ten\n    turn(90)').code, 'forward(10)\nturn(90)');
});

// ---- what is refused ----------------------------------------------------------------------------------------------------
test('imports, exec, files and other ways out are refused', () => {
  refused('import os', 'import');
  refused('from thymio import *', 'from');
  refused('exec("forward(1)")', 'exec');
  refused('open("x")', 'open');
  refused('x = __import__("os")', '_');
  refused('forward(1)\nraise Exception()', 'raise');
  refused('class A:\n    pass', 'class');
  refused('f = lambda: 1', 'lambda');
  refused('try:\n    forward(1)\nexcept:\n    pass', 'try');
  refused('forward(1); import os');
});

test('names the program was not given are refused (what a small model invents)', () => {
  refused('robot.move_forward(10)', 'unknown name');
  refused('move(10)', 'move');
  refused('time.sleep(1)', 'time');
  refused('motors.set_speed(1, 1)', 'motors');
  refused('forward(10)\nspeak("hello")', 'speak');
});

test('firmware calls that change what the robot keeps, or reach the hardware bus, are refused', () => {
  refused('m = thymio.MOTORS()\nm.save_distance_calibration()', 'save_distance_calibration');
  refused('m = thymio.MOTORS()\nm.set_distance_calibration(1, 1)', 'set_distance_calibration');
  refused('c = thymio.COLOR_SENSOR()\nc.calibrate_and_save_white()', 'calibrate_and_save_white');
  refused('i = thymio.I2C()', 'I2C');
  refused('s = thymio.SOUND()\ns.set_volume(0)', 'set_volume');
  refused('b = thymio.BEHAVIORS()\nb.enable_behaviors()', 'BEHAVIORS');
});

test('a loop that calls no function could not be stopped: refused', () => {
  refused('while True:\n    pass', 'loop');
  refused('x = 0\nwhile x < 10:\n    x = x + 1', 'loop');
  refused('for i in range(100000000):\n    x = i', 'loop');
  refused('p = thymio.PROXIMITY(2)\nwhile p.value() < 2000:\n    pass', 'loop');
  ok('while True:\n    wait(1)');                       // watched: the robot ends it after 30 s, or at a touch of the centre button
});

test('badly written programs are refused before they reach the robot', () => {
  refused('forward(10', 'brackets');
  refused('for i in range(3):\nforward(1)', 'block');
  refused('forward(1)\n    turn(1)', 'indent');
  refused('else:\n    forward(1)', 'matching');
  refused('x = "unclosed\nforward(1)', 'not closed');
  refused('forward(10) é', 'ASCII');
  refused('"""text"""', 'triple');
  refused('x = 5cm', 'number');
  refused('\n'.repeat(1) + Array.from({ length: MAX_LINES + 1 }, () => 'forward(1)').join('\n'), 'too long');
  refused('forward(1)  \n' + `x = "${'a'.repeat(60)}"`, 'short');
});

// ---- the model's text -> code -------------------------------------------------------------------------------------------
test('the code is taken out of what the model said', () => {
  assert.equal(extractCode('forward(10)\nturn(-90)'), 'forward(10)\nturn(-90)');
  assert.equal(extractCode('```python\nforward(10)\nturn(-90)\n```'), 'forward(10)\nturn(-90)');
  assert.equal(extractCode('```\nforward(10)\n```\nThis program moves forward.'), 'forward(10)');
  assert.equal(extractCode('Here is the program:\nforward(10)\n\nThis moves the robot.'), 'forward(10)');
  assert.equal(extractCode('for i in range(2):\n\tforward(5)\n\tturn(90)'), 'for i in range(2):\n    forward(5)\n    turn(90)');
  assert.equal(extractCode('I cannot do that.'), '');
  assert.equal(extractCode('<think>hmm</think>forward(3)'), 'forward(3)');
});

test('the examples given to the model are not the test sentences', async () => {
  const { TESTS } = await import('../src/sentences.js');
  for (const lang of ['fr', 'en', 'de', 'it']) {
    const given = new Set(scriptMessages(lang, 'x').filter((m) => m.role === 'user').map((m) => m.content.toLowerCase()));
    for (const t of TESTS[lang]) assert.ok(!given.has(t.text.toLowerCase()), `${lang}: "${t.text}" is both an example and a test`);
  }
});

test('the prompt names every helper, and has worked examples in each language', () => {
  for (const h of HELPERS) assert.ok(scriptSystemPrompt('fr').includes(h + '('), h);
  for (const lang of ['fr', 'en', 'de', 'it']) {
    const m = scriptMessages(lang, 'Avance.');
    assert.equal(m[0].role, 'system');
    assert.equal(m.at(-1).content, 'Avance.');
    assert.equal(m.length, 2 + 44);
    for (const msg of m.filter((x) => x.role === 'assistant')) assert.ok(checkCode(takeSays(msg.content).code).ok && !takeSays(msg.content).problems.length, `example not accepted by the page: ${msg.content}`);
  }
});

// ---- the script for the robot -------------------------------------------------------------------------------------------
test('the program and the sound name are put in the script; a bad sound name is refused', () => {
  const s = buildScript(prelude, 'forward(10)\nturn(-90)', { sound: 'vc_ok.mp3' });
  assert.ok(s.includes('SOUND_FILE = "vc_ok.mp3"'));
  assert.ok(buildScript(prelude, 'stop()', { sound: 'vc_ok.mp3', soundMs: 1800 }).includes('SOUND_MS = 1800'));
  assert.ok(s.includes('CODE = "forward(10)\\nturn(-90)"'));
  assert.ok(buildScript(prelude, 'stop()').includes('SOUND_FILE = ""'));
  assert.throws(() => buildScript(prelude, 'stop()', { sound: 'x";import os' }), /Unsuitable/);
  assert.throws(() => buildScript(prelude, 'forward(10) é'), /ASCII/);
  assert.throws(() => buildScript('no markers here', 'stop()'), /lost/);
});

test('a program with a quote or a quote-like text cannot leave its string', () => {
  const c = ok('print("a\'b")');
  const s = buildScript(prelude, c.code);
  assert.ok(s.includes('CODE = "print(\\"a\'b\\")"'));
});

// ---- the real script on a simulated robot -------------------------------------------------------------------------------
function simulate(code, scenario = {}) {
  const c = checkCode(code);
  assert.ok(c.ok, c.problems.join('; '));
  const src = join(dir, `p${++counter}.py`);
  writeFileSync(src, buildScript(prelude, c.code, { sound: scenario.sound === undefined ? null : scenario.sound, soundMs: scenario.soundMs }));
  const file = join(dir, `s${counter}.json`);
  const res = join(dir, `r${counter}.json`);
  writeFileSync(file, JSON.stringify({ source: src, end: 60000, sounds: {}, ...scenario }));
  const r = spawnSync('python3', ['-I', join(here, 'script_sim.py'), file, res], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(readFileSync(res, 'utf8'));
}
const prints = (o) => o.lines.map((l) => l[1]);
const moving = (o) => o.motor.filter((m) => m[1] !== 0 || m[2] !== 0);

test('the simulator needs python3', () => assert.ok(python));

test('forward(10) drives about 1 s at the cards mode speed, then stops, then gives the robot back', () => {
  const o = simulate('forward(10)');
  assert.deepEqual(moving(o)[0].slice(1), [300, 300]);
  const start = moving(o)[0][0];
  const stopAt = o.motor.find((m) => m[0] > start && m[1] === 0)[0];
  assert.ok(stopAt - start >= 990 && stopAt - start <= 1100, `drove ${stopAt - start} ms`);       // 10 cm of 15 cm = 1000 ms
  assert.deepEqual(prints(o).map((x) => x.trim()), ['vc:go', 'vc:end', 'vc:fin', 'vc:fin']);
  assert.equal(o.behaviors[0][1], 'off');
  assert.equal(o.behaviors.at(-1)[1], 'on');
  assert.deepEqual(o.motor.at(-1).slice(1), [0, 0]);
  assert.equal(o.ended, 'returned');
});

test('backward uses the backward calibration and the opposite sign; a bigger distance is longer', () => {
  const o = simulate('backward(15)', { calib: 7500000, calib_bw: 3750000 });                      // the robot's backward is twice as fast
  assert.deepEqual(moving(o)[0].slice(1), [-300, -300]);
  const stopAt = o.motor.find((m) => m[0] > moving(o)[0][0] && m[1] === 0)[0];
  assert.ok(stopAt >= 740 && stopAt <= 850, `${stopAt}`);
});

test('a distance beyond the limits is cut: 1000 cm is 100 cm, a negative one is 1 cm', () => {
  const far = simulate('forward(1000)');
  const t = moving(far)[0][0];
  const stopAt = far.motor.find((m) => m[0] > t && m[1] === 0)[0];
  assert.ok(stopAt - t >= 9900 && stopAt - t <= 10200, `${stopAt - t}`);
  const near = simulate('forward(-5)');
  const t2 = moving(near)[0][0];
  assert.ok(near.motor.find((m) => m[0] > t2 && m[1] === 0)[0] - t2 < 200);
});

test('turn: positive is left, the firmware controller does it, turns are limited to 360 degrees', () => {
  const o = simulate('turn(90)\nturn(-45)\nturn(1000)');
  assert.deepEqual(o.rot.map((r) => r[1]), [90, -45, 360, 0]);      // (the last one is the stop at the end)
  assert.ok(o.rot[1][0] - o.rot[0][0] >= 900);                      // the second turn waited for the first (10 ms per degree)
  assert.equal(o.rot[0][2], 300);
});

test('lights: all four on, the others off, kept 5 s after the program, then given back', () => {
  const o = simulate('leds(16, 0, 0)\nwait(1)');
  const on = o.leds.filter((l) => l[2] === 16 && l[3] === 0 && l[4] === 0);
  assert.equal(new Set(on.map((l) => l[1])).size, 4);
  const off = o.leds.filter((l) => l[2] === 0 && l[3] === 0 && l[4] === 0 && l[0] > on[0][0]);
  assert.ok(off[0][0] - on[0][0] >= 5900 && off[0][0] - on[0][0] <= 6300, `${off[0][0] - on[0][0]}`);   // 1 s of wait + 5 s of hold
  assert.equal(simulate('leds(99, -4, 3)').leds.find((l) => l[2] > 0 || l[4] > 0).slice(2).join(), '16,0,3');
});

test('while not obstacle(): the robot goes until the sensor sees something, and stops', () => {
  const o = simulate('while not obstacle():\n    go(200, 200)\nstop()', { prox: [[0, 100], [2500, 4200]] });
  assert.deepEqual(moving(o)[0].slice(1), [200, 200]);
  const stopAt = o.motor.find((m) => m[1] === 0 && m[0] > 0)[0];
  assert.ok(stopAt >= 2500 && stopAt <= 2600, `${stopAt}`);
  assert.equal(o.ended, 'returned');
});

test('the stored answer is played first, the program starts when it has ended (voice first, then action)', () => {
  const o = simulate('forward(5)', { sound: 'vc_ok.mp3', sounds: { 'vc_ok.mp3': 1500 } });
  const played = o.sounds.find((s) => s[1] === 'play');
  assert.equal(played[2], 'vc_ok.mp3');
  assert.ok(moving(o)[0][0] >= played[0] + 1500, `moved at ${moving(o)[0][0]}, sound began at ${played[0]}`);
});

test('the robot reports how long its sound really lasted', () => {
  const o = simulate('forward(5)', { sound: 'vc_ok.mp3', sounds: { 'vc_ok.mp3': 1500 }, soundMs: 1500 });
  const p = prints(o).find((x) => x.startsWith('vc:sound '));
  assert.ok(p, prints(o).join(' | '));
  const [, ms, done] = p.split(' ');
  assert.ok(Number(ms) >= 1500 && Number(ms) < 1700, p);
  assert.equal(done, 'True');
});

test('a "finished" signal that arrives long before the sound ends (the chime\'s) does not start the program early', () => {
  const o = simulate('forward(5)', { sound: 'vc_ok.mp3', sounds: { 'vc_ok.mp3': 1500 }, soundMs: 1500, spuriousFlags: [300] });
  const played = o.sounds.find((s) => s[1] === 'play');
  assert.ok(moving(o)[0][0] >= played[0] + 1050, `moved at ${moving(o)[0][0]}, sound began at ${played[0]}`);
});

test('a missing sound does not stop the program: it is reported, and the program runs at once', () => {
  const o = simulate('forward(5)', { sound: 'vc_ok.mp3', sounds: {} });
  assert.ok(prints(o).some((p) => p.startsWith('vc:sound-failed')));
  assert.ok(moving(o).length > 0);
  assert.ok(moving(o)[0][0] < 100);
});

test('an endless program is ended after 30 s, the motors stopped and the robot given back', () => {
  const o = simulate('while True:\n    go(200, 200)');
  assert.ok(prints(o).includes('vc:over time'));
  assert.ok(o.at >= 30000 && o.at <= 30500, `${o.at}`);
  assert.deepEqual(o.motor.at(-1).slice(1), [0, 0]);
  assert.equal(o.behaviors.at(-1)[1], 'on');
  assert.equal(o.ended, 'returned');
});

test('a touch of the centre button ends the program at once', () => {
  const o = simulate('for i in range(100):\n    forward(15)', { buttons: [{ t: 2500, d: 200 }] });
  assert.ok(prints(o).includes('vc:over button'));
  assert.ok(o.at >= 2500 && o.at <= 2900, `${o.at}`);                    // (0.3 s after the motors stop: the last lines)
  assert.deepEqual(o.motor.at(-1).slice(1), [0, 0]);
});

test('a mistake in the program is reported, after the motors are stopped', () => {
  const o = simulate('forward(2)\nx = 1 / 0\nforward(50)');
  assert.ok(prints(o).some((p) => p.startsWith('vc:error')), prints(o).join(' | '));
  assert.ok(o.at < 3000);
  assert.deepEqual(o.motor.at(-1).slice(1), [0, 0]);
  // (a syntax error is caught too: exec compiles at run time, after the answer sound)
  const s = simulate('forward(2)\nreturn 5');
  assert.ok(prints(s).some((p) => p.startsWith('vc:error')));
});

test('a program can use the firmware API directly, and a beep waits for its end', () => {
  const o = simulate('m = thymio.MOTORS()\nm.set_speed(100, -100)\nwait(1)\nm.set_speed(0, 0)\nbeep(440, 1)');
  assert.deepEqual(moving(o)[0].slice(1), [100, -100]);
  assert.deepEqual(o.sounds.find((s) => s[1] === 'tone').slice(2), [440, 10]);
  assert.ok(o.at >= 2000);
});

test('a program that defines its own alive() or forward() cannot disarm the helpers', () => {
  const o = simulate('def alive():\n    pass\nforward = 0\nwhile True:\n    go(200, 200)');
  assert.ok(prints(o).includes('vc:over time'), prints(o).join(' | '));
  assert.ok(o.at >= 30000 && o.at <= 30500);
});

test('the rough judge of the nine test sentences reads the program', () => {
  const j = matchesExpectation;
  assert.equal(j('forward(10)', { action: 'forward', cm: 10 }), true);
  assert.equal(j('forward(50)', { action: 'forward', cm: 10 }), false);
  assert.equal(j('backward(10)', { action: 'forward' }), false);
  assert.equal(j('forward(3)', { action: 'forward' }), true);
  assert.equal(j('turn(90)', { action: 'turn', sign: 1 }), true);
  assert.equal(j('turn(-90)', { action: 'turn', sign: 1 }), false);
  assert.equal(j('turn( -45 )', { action: 'turn', sign: -1 }), true);
  assert.equal(j('stop()', { action: 'stop' }), true);
  assert.equal(j('forward(5)\nstop()', { action: 'stop' }), false);
  assert.equal(j('leds(16, 0, 0)\nwait(2)', { action: 'leds', on: true, color: 'red' }), true);
  assert.equal(j('leds(0, 0, 16)', { action: 'leds', on: true, color: 'red' }), false);
  assert.equal(j('leds(16,16,16)', { action: 'leds', on: true }), true);
  assert.equal(j('leds_off()', { action: 'leds', on: false }), true);
  assert.equal(j('leds(0, 0, 0)', { action: 'leds', on: false }), true);
  assert.equal(j('', { action: 'none' }), true);
  assert.equal(j('forward(1)', { action: 'none' }), false);
  assert.equal(j('backward(5)', { action: 'backward', cm: 5 }), true);
});

test('the three stored phrases exist in every language, and the "ok" one is played by the program script', async () => {
  const { PHRASES, storedPlan, storedName, STORED_KEYS } = await import('../src/stored.js');
  assert.deepEqual(STORED_KEYS, ['think', 'ok', 'sorry']);
  for (const lang of ['fr', 'en', 'de', 'it']) {
    for (const k of STORED_KEYS) assert.ok(PHRASES[lang][k]?.length > 3, `${lang}/${k}`);
    assert.ok(storedPlan(lang).some((p) => p.key === 'ok' && p.name === storedName('ok', lang)));
  }
});

// ---- the ground sensors: line and table edge (the firmware's own limits: edge < 180, black < 300, white > 700) ----------------------
test('the ground helpers are in the list the page accepts, and every one is told to the model', () => {
  for (const h of ['on_line', 'line_left', 'line_right', 'edge', 'edge_left', 'edge_right', 'follow_line']) {
    assert.ok(HELPERS.includes(h), h);
    assert.ok(scriptSystemPrompt('en').includes(h + '('), h);
  }
});

test('"until the edge of the table": the robot goes on while the table is under both sensors, and stops when it ends under one', () => {
  const o = simulate('while not edge():\n    go(200, 200)\nstop()', { ground: [[0, 900, 900], [2000, 900, 120]] });
  assert.deepEqual(moving(o)[0].slice(1), [200, 200]);
  const stopAt = o.motor.find((m) => m[1] === 0 && m[0] > 0)[0];
  assert.ok(stopAt >= 2000 && stopAt <= 2100, `${stopAt}`);
  assert.equal(o.ended, 'returned');
  // 180 is the firmware's limit: 181 is still table, 179 is the edge
  const near = simulate('while not edge():\n    go(200, 200)\nstop()', { ground: [[0, 900, 900], [1000, 181, 900], [2000, 179, 900]] });
  assert.ok(near.motor.find((m) => m[1] === 0 && m[0] > 0)[0] >= 2000);
});

test('edge_left / edge_right tell which side: the program can turn away from it', () => {
  const o = simulate('if edge_left():\n    turn(-90)\nelif edge_right():\n    turn(90)', { ground: [[0, 50, 900]] });
  assert.equal(o.rot[0][1], -90);
  const p = simulate('if edge_left():\n    turn(-90)\nelif edge_right():\n    turn(90)', { ground: [[0, 900, 50]] });
  assert.equal(p.rot[0][1], 90);
  const none = simulate('if edge():\n    turn(90)', { ground: [[0, 900, 900]] });
  assert.deepEqual(none.rot.map((r) => r[1]), [0]);                  // (only the stop at the end)
});

test('on_line: black (under 300) under either sensor; white (over 700) clears it; in between the last answer stays (the firmware hysteresis)', () => {
  const run = (g) => simulate(`print(on_line())\nwait(1)\nprint(on_line())\nwait(1)\nprint(on_line())\nprint(line_left(), line_right())`, { ground: g });
  const o = run([[0, 900, 900], [500, 250, 900], [1500, 500, 500], [2500, 900, 900]]);
  const p = prints(o).filter((x) => x.startsWith('True') || x.startsWith('False'));
  assert.deepEqual(p.slice(0, 3), ['False', 'True', 'True']);          // 250 is black; 500 (between) keeps it
  const q = simulate('print(on_line())\nwait(1)\nprint(on_line())', { ground: [[0, 900, 900], [500, 500, 500]] });
  assert.deepEqual(prints(q).filter((x) => /^(True|False)$/.test(x)), ['False', 'False']);   // never black: 500 alone is not enough
  const side = simulate('print(line_left(), line_right())', { ground: [[0, 100, 900]] });
  assert.ok(prints(side).includes('True False'));
});

test('"until the black line": goes on over white, stops on black', () => {
  const o = simulate('while not on_line():\n    go(200, 200)\nstop()', { ground: [[0, 900, 900], [1500, 900, 80]] });
  const stopAt = o.motor.find((m) => m[1] === 0 && m[0] > 0)[0];
  assert.ok(stopAt >= 1500 && stopAt <= 1600, `${stopAt}`);
});

test('follow_line is the firmware line tracker: it turns towards the black side, goes straight when both see it, and looks for it when lost', () => {
  const o = simulate('follow_line(6)', { ground: [[0, 900, 900], [1000, 900, 100], [2000, 100, 100], [3000, 100, 900], [4000, 900, 900]] });
  const speeds = (a, b) => o.motor.filter((m) => m[0] >= a && m[0] < b).map((m) => m.slice(1).join(','));
  assert.deepEqual(speeds(0, 1000), ['300,-300']);                     // nothing seen at the start: spin to the right until the line is found
  assert.deepEqual(speeds(1000, 2000), ['300,0']);                     // black under the right sensor: the left wheel drives, the robot turns right
  assert.deepEqual(speeds(2000, 3000), ['300,300']);                   // both black, equal values: straight
  assert.deepEqual(speeds(3000, 4000), ['0,300']);                     // black under the left sensor: turn left
  assert.deepEqual(speeds(4000, 4500), ['-300,300']);                  // lost it on the left: keep turning left
  assert.deepEqual(o.motor.at(-1).slice(1), [0, 0]);
  assert.ok(o.at >= 6000 && o.at <= 6500, `${o.at}`);
});

test('follow_line corrects its speed with the difference of the two values, as the firmware does ((left - right) >> 3)', () => {
  const o = simulate('follow_line(2)', { ground: [[0, 200, 40]] });   // both black, the left one a little lighter: (200 - 40) >> 3 = 20
  assert.deepEqual(moving(o)[0].slice(1), [320, 280]);
  const p = simulate('follow_line(2)', { ground: [[0, 40, 200]] });
  assert.deepEqual(moving(p)[0].slice(1), [280, 320]);
});

test('follow_line lasts at most 30 s whatever the program asks, and the centre button ends it', () => {
  const o = simulate('follow_line(500)', { ground: [[0, 100, 100]] });
  assert.ok(o.at >= 30000 && o.at <= 30300, `${o.at}`);
  const b = simulate('follow_line(20)', { ground: [[0, 100, 100]], buttons: [{ t: 1500, d: 200 }] });
  assert.ok(prints(b).includes('vc:over button'));
  assert.deepEqual(b.motor.at(-1).slice(1), [0, 0]);
});

// ---- a condition is watched, not asked once ------------------------------------------------------------------------------------
test('one single "if" on a sensor, for a sentence with "if / when", is put in a loop that looks again every 0.1 s', () => {
  const once = 'if edge():\n    leds(16, 0, 0)\nelse:\n    leds_off()\nstop()';
  const w = watchCondition(once, 'Si tu es au bord de la table, deviens rouge.');
  assert.equal(w.changed, true);
  assert.equal(w.code, 'while True:\n    if edge():\n        leds(16, 0, 0)\n    else:\n        leds_off()\n    wait(0.1)');
  assert.equal(checkCode(w.code).ok, true);
  for (const s of ['If you are at the edge of the table, turn red.', 'Wenn du am Tischrand bist, leuchte rot.', 'Se sei al bordo del tavolo, diventa rosso.', 'Dès que tu vois un obstacle, recule.', 'Quand tu es sur la ligne, bip.', 'As soon as you see an obstacle, go back.']) {
    assert.equal(watchCondition('if obstacle():\n    backward(10)', s).changed, true, s);
  }
});

test('the watching loop runs on the simulated robot: red at the edge, off again when the edge is gone, ends by itself', () => {
  const w = watchCondition('if edge():\n    leds(16, 0, 0)\nelse:\n    leds_off()', 'Si tu es au bord de la table, deviens rouge.');
  const o = simulate(w.code, { ground: [[0, 900, 900], [1000, 900, 90], [2000, 900, 900]] });
  const led = (t) => o.leds.filter((l) => l[1] === 0 && l[0] <= t).at(-1)?.slice(2);
  assert.ok(prints(o).includes('vc:over time'));                   // (the 30 s limit ends it)
  assert.ok(o.at >= 30000 && o.at <= 30500, `${o.at}`);
  assert.deepEqual(led(500), [0, 0, 0]);                           // table under both sensors: off
  assert.deepEqual(led(1500), [16, 0, 0]);                         // the edge: red
  assert.deepEqual(led(2500), [0, 0, 0]);                          // back on the table: off
});

test('what is not one single sensor check is left alone', () => {
  const q = 'Si tu es au bord de la table, deviens rouge.';
  assert.equal(watchCondition('while True:\n    if edge():\n        leds(16, 0, 0)\n    wait(0.1)', q).changed, false);       // already a loop
  assert.equal(watchCondition('forward(10)\nif edge():\n    leds(16, 0, 0)', q).changed, false);                                // something before it
  assert.equal(watchCondition('if edge():\n    leds(16, 0, 0)\nforward(5)', q).changed, false);                              // something after it
  assert.equal(watchCondition('p = thymio.PROXIMITY(2)\nif p.value() > 100:\n    leds(16, 0, 0)', q).changed, false);
  assert.equal(watchCondition('if edge():\n    leds(16, 0, 0)', 'Allume tes LED en rouge.').changed, false);               // no "if / when" in the sentence
  assert.equal(watchCondition('if edge():\n    leds(16, 0, 0)', 'Il est arrivé au bord.').changed, false);                   // ("si" inside no word)
  assert.equal(watchCondition('', q).changed, false);
  assert.equal(watchCondition('if edge():\n    leds(16, 0, 0)\nelse:\n    leds_off()\nwait(0.1)', q).code, 'while True:\n    if edge():\n        leds(16, 0, 0)\n    else:\n        leds_off()\n    wait(0.1)');   // a trailing wait of the model's own
});

// ---- the colour sensor under the robot ----------------------------------------------------------------------------------
const GREY = [0, 0, 5, 55];
test('sees("red"): the robot drives until it is on the red sheet, and switches the sensor\'s lamp on', () => {
  const o = simulate('while not sees("red"):\n    go(200, 200)\nstop()', { floor: [GREY, [2000, 2, 80, 60]] });
  assert.ok(o.lamp.length >= 1);
  const stopped = o.motor.find((m) => m[1] === 0 && m[0] > 500);
  assert.ok(stopped && stopped[0] >= 2000 && stopped[0] < 2400, JSON.stringify(o.motor));
  assert.equal(o.ended, 'returned');
});

test('the colour classes are the firmware\'s: each sheet is seen as its own colour', () => {
  const sheets = { red: [2, 80, 60], orange: [22, 80, 60], green: [60, 70, 50], blue: [235, 70, 40], purple: [300, 60, 40], white: [0, 3, 80], black: [0, 3, 10] };
  for (const [name, [h, s, v]] of Object.entries(sheets)) {
    const code = ['red', 'orange', 'green', 'blue', 'purple', 'white', 'black'].map((c) => `if sees("${c}"):\n    print("${c}")`).join('\n');
    const o = simulate(code, { floor: [[0, h, s, v]] });
    assert.deepEqual(prints(o).filter((x) => !x.startsWith('vc:')), [name], name);
  }
  const dark = simulate('if sees("green"):\n    print("green")', { floor: [[0, 150, 70, 40]] });       // the dark green print
  assert.ok(prints(dark).includes('green'));
});

test('a single strange reading is not believed: two readings must agree', () => {
  const o = simulate('if sees("red"):\n    print("red")', { floor: [GREY, [180, 2, 80, 60]] });             // red from the second reading on
  assert.ok(!prints(o).includes('red'));
});

test('colour names in the four languages are translated; a colour the robot cannot tell is reported', () => {
  assert.equal(colourName('Rouge'), 'red');
  assert.equal(colourName('grün'), 'green');
  assert.equal(colourName('vert foncé'), 'green');
  assert.equal(colourName('weiß'), 'white');
  assert.equal(colourName('jaune'), 'orange');
  assert.equal(colourName('viola'), 'purple');
  assert.equal(colourName('brown'), null);
  const f = fixColours('if sees("grün"):\n    stop()\nif sees(\'blue\'):\n    stop()\nif sees("brown"):\n    stop()');
  assert.ok(f.code.includes('sees("green")') && f.code.includes('sees("blue")'));
  assert.deepEqual(f.unknown, ['brown']);
});

// ---- saying something -------------------------------------------------------------------------------------------------
test('the sentences of say() stay on the page: the robot gets numbers, the page shows the sentences', () => {
  const t = takeSays('if edge():\n    say("Oui, je suis au bord de l\'évier.")\nelse:\n    print(\'Non.\')');
  assert.equal(t.code, 'if edge():\n    say(0)\nelse:\n    say(1)');
  assert.deepEqual(t.texts, ["Oui, je suis au bord de l'évier.", 'Non.']);
  assert.deepEqual(t.problems, []);
  assert.ok(checkCode(t.code).ok);
  assert.equal(withSays(t.code, t.texts).split('\n')[1], '    say("Oui, je suis au bord de l\'évier.")');
});

test('say() takes one sentence in quotes, nothing else', () => {
  for (const code of ['say(x)', 'say("a" + name)', 'say(f"{x}")', 'say(0)']) assert.ok(takeSays(code).problems.length, code);
});

test('a sentence said inside a while loop ends the loop, after the rest of its block', () => {
  assert.equal(breakAfterSay('while True:\n    if sees("red"):\n        say(0)\n        backward(5)\n    wait(0.1)'),
    'while True:\n    if sees("red"):\n        say(0)\n        backward(5)\n        break\n    wait(0.1)');
  assert.equal(breakAfterSay('for i in range(3):\n    say(0)'), 'for i in range(3):\n    say(0)');
  assert.equal(breakAfterSay('if edge():\n    say(0)'), 'if edge():\n    say(0)');
  assert.ok(checkCode(breakAfterSay('while True:\n    say_colour()\n    wait(1)')).ok);
});

test('a lone reading is recognised', () => {
  assert.equal(loneReading('edge()'), 'edge()');
  assert.equal(loneReading('sees("red")'), 'sees("red")');
  assert.equal(loneReading('if edge():\n    stop()'), null);
  assert.equal(loneReading('forward(5)'), null);
});

test('on the robot, what is said is reported at the end (twice), by number; the colour by its name', () => {
  const o = simulate('if edge():\n    say(0)\nelse:\n    say(1)\nsay_colour()', { ground: [[0, 90, 90]], floor: [[0, 2, 80, 60]] });
  const last = prints(o).filter((x) => x.includes('vc:fin'));
  assert.deepEqual(last.map((x) => x.trim()), ['vc:told 0,red vc:fin', 'vc:told 0,red vc:fin']);
  assert.ok(last[0].length >= 100, 'long enough for the firmware to send it at once');
  const none = simulate('say_colour()', {});
  assert.ok(prints(none).some((x) => x.startsWith('vc:told none vc:fin')));
  const silent = prints(simulate('forward(5)'));
  assert.ok(silent.some((x) => x.startsWith('vc:fin')) && !silent.some((x) => x.startsWith('vc:told')));
});

test('"tell me if you see..." asks about now: not turned into a watching loop', () => {
  for (const sentence of ['dis-moi si tu vois du rouge', 'peux-tu me dire si tu vois du rouge', 'vérifie si tu es au bord', 'tell me if you see red', 'dimmi se vedi il rosso'])
    assert.equal(watchCondition('if sees("red"):\n    say(0)', sentence).changed, false, sentence);
  assert.equal(watchCondition('if sees("red"):\n    say(0)', 'si tu vois du rouge, dis bravo').changed, true);
});
