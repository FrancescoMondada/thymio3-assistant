// Left and right read from a sentence, and the sign of the turns in a program set from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { directionsIn } from '../src/directions.js';
import { fixTurnDirections, checkCode } from '../src/pyscript.js';

test('left and right words, in four languages, in the order said', () => {
  assert.deepEqual(directionsIn('Tourne à gauche'), ['L']);
  assert.deepEqual(directionsIn('Tourne à droite de quarante-cinq degrés.'), ['R']);
  assert.deepEqual(directionsIn('Turn left, then right'), ['L', 'R']);
  assert.deepEqual(directionsIn('Dreh dich zweimal nach links'), ['L']);
  assert.deepEqual(directionsIn('Dreh dich nach rechts und dann nach links'), ['R', 'L']);
  assert.deepEqual(directionsIn('Gira a sinistra'), ['L']);
  assert.deepEqual(directionsIn('Gira a destra'), ['R']);
  assert.deepEqual(directionsIn('Die linke Seite'), ['L']);
});

test('words that are not a direction are not read as one', () => {
  assert.deepEqual(directionsIn('Va tout droit'), []);                 // straight ahead
  assert.deepEqual(directionsIn('Avance jusqu\'à un obstacle'), []);
  assert.deepEqual(directionsIn('All right, go forward'), []);
  assert.deepEqual(directionsIn('Turn right now'), []);
  assert.deepEqual(directionsIn('Fais un demi-tour'), []);
  assert.deepEqual(directionsIn(''), []);
  assert.deepEqual(directionsIn(undefined), []);
});

const fix = (code, sentence) => fixTurnDirections(code, sentence);

test('the programs the real Coder 1.5B model got wrong on 2026-12-21 are corrected', () => {
  assert.equal(fix('turn(-90)\nwhile not obstacle():\n    forward(200)\nstop()', 'Turn left then go forward until you see a wall.').code, 'turn(90)\nwhile not obstacle():\n    forward(200)\nstop()');
  assert.equal(fix('turn(-90)\nturn(-90)', 'Dreh dich zweimal nach links.').code, 'turn(90)\nturn(90)');
  assert.deepEqual(fix('turn(-90)\nturn(-90)', 'Dreh dich zweimal nach links.').changes.map((c) => c.to), ['turn(90)', 'turn(90)']);
});

test('only left words: every turn is positive; only right words: every turn is negative', () => {
  assert.equal(fix('turn(-45)', 'Tourne à gauche').code, 'turn(45)');
  assert.equal(fix('turn(90)', 'Tourne à droite').code, 'turn(-90)');
  assert.equal(fix('for i in range(4):\n    forward(10)\n    turn(90)', 'Fais un carré en tournant à droite').code, 'for i in range(4):\n    forward(10)\n    turn(-90)');
  assert.equal(fix('turn( - 30 )', 'Gira a sinistra').code, 'turn(30)');
});

test('a turn that is already the right way round is left alone, and nothing is reported', () => {
  const r = fix('turn(90)', 'Tourne à gauche');
  assert.deepEqual([r.code, r.changes], ['turn(90)', []]);
  assert.deepEqual(fix('turn(-90)', 'Turn right').changes, []);
});

test('both words: paired in order when there are as many turns as words, else left as written', () => {
  assert.equal(fix('turn(-90)\nforward(5)\nturn(-90)', 'Tourne à gauche, avance, puis tourne à droite').code, 'turn(90)\nforward(5)\nturn(-90)');
  assert.equal(fix('turn(90)\nturn(90)', 'Turn right then left').code, 'turn(-90)\nturn(90)');
  // a loop is one call: three words, one call: not paired
  const loop = 'for i in range(2):\n    turn(-90)';
  assert.deepEqual(fix(loop, 'Turn left, right, left').changes, []);
});

test('no direction word, no turn, or an angle that is not a plain number: nothing changes', () => {
  assert.equal(fix('turn(-180)', 'Fais un demi-tour').code, 'turn(-180)');
  assert.equal(fix('forward(10)', 'Tourne à gauche').code, 'forward(10)');
  assert.equal(fix('a = -90\nturn(a)', 'Tourne à gauche').code, 'a = -90\nturn(a)');
  assert.equal(fix('turn(0)', 'Tourne à gauche').code, 'turn(0)');
  assert.equal(fix('', 'Tourne à gauche').code, '');
});

test('a corrected program is still accepted by the page', () => {
  const c = checkCode('turn(-90)\nforward(10)');
  assert.ok(c.ok);
  assert.ok(checkCode(fix(c.code, 'Tourne à gauche et avance').code).ok);
});
