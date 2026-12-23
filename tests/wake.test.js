import test from 'node:test';
import assert from 'node:assert/strict';
import { findWake, sound, distance } from '../src/wake.js';

test('the name at the start, with what follows as the command', () => {
  assert.deepEqual(findWake('Thymio, avance de dix centimètres.'), { found: true, command: 'avance de dix centimètres.', name: 'Thymio' });
  assert.equal(findWake('Thymio avance').command, 'avance');
  assert.equal(findWake('Thymio : recule !').command, 'recule !');
  assert.equal(findWake('thymio, comment tu t\'appelles ?').command, "comment tu t'appelles ?");
});

test('the name alone is found, with no command', () => {
  for (const t of ['Thymio', 'Thymio ?', 'thymio.', 'Thymio !']) { const w = findWake(t); assert.equal(w.found, true, t); assert.equal(w.command, '', t); }
});

test('the ways Whisper may write the name', () => {
  for (const name of ['Timio', 'Tymio', 'Thimio', 'Timmy', 'Thymio', 'Tymiot', 'Thymios', 'Timéo', 'Ti mio', 'Thy mio', 'Tim io']) {
    const w = findWake(`${name}, avance`);
    assert.equal(w.found, true, name);
    assert.equal(w.command, 'avance', name);
  }
});

test('a greeting may come first: Salut / Hé / Dis / Hello Thymio', () => {
  for (const g of ['Salut', 'Hé', 'Hey', 'Dis', 'Ok', 'Hello', 'Hallo', 'Ciao', 'Coucou']) {
    const w = findWake(`${g} Thymio, recule`);
    assert.equal(w.found, true, g);
    assert.equal(w.command, 'recule', g);
  }
});

test('not the name: other words, the name later in the sentence, or too far from it', () => {
  for (const t of ['Avance, Thymio', 'Il est timide', 'Tiens, regarde', 'Tim, avance', 'Timothée avance', 'Dimio avance', 'Dis donc Thymio', 'Allume tes LED en rouge', 'Merci d\'avoir regardé cette vidéo', '', '   ']) {
    assert.equal(findWake(t).found, false, JSON.stringify(t));
  }
});

test('helpers: the sound of a word, and the distance', () => {
  assert.equal(sound('Thymio'), 'timio');
  assert.equal(sound('Timmy'), 'timi');
  assert.equal(distance('timio', 'timi'), 1);
  assert.equal(distance('timio', 'timide'), 2);
});

test('a greeting and the name written as one word are still the name (heard on a real run: "Salutimeo")', () => {
  for (const w of ['Salutimeo', 'Salut Thymio', 'Hellotimio', 'Disthymio', 'Bonjourtimio', 'Coucoutimio']) assert.equal(findWake(`${w}! Comment tu t'appelles ?`).found, true, w);
  assert.equal(findWake("Salutimeo! Comment tu t'appelles?").command, "Comment tu t'appelles?");
});

test('long words that merely start like a greeting are not the name', () => {
  for (const w of ['Salutations', 'Saluer', 'Hellénique', 'Dissection', 'Okapi', 'Bonjourno']) assert.equal(findWake(`${w} tout le monde`).found, false, w);
});

test('spellings heard on real recordings: Timur', () => {
  for (const t of ['Timur tu as combien de capteurs ?', 'Timur, avance', 'Timor, recule.', 'Salut Timur, tourne']) assert.equal(findWake(t).found, true, t);
  assert.equal(findWake('Timur tu as combien de capteurs ?').command, 'tu as combien de capteurs ?');
  for (const t of ['Timide, tu es là ?', 'Timbre ceci', 'Timing parfait', 'Tu as combien de capteurs ?', 'Tamara viens ici']) assert.equal(findWake(t).found, false, t);
});
