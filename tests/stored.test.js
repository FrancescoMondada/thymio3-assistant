import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORED_KEYS, storedName, isMine, isPhrase, PHRASES, storedPlan, playScript } from '../src/stored.js';

test('there are three stored phrases, in every language', () => {
  assert.deepEqual(STORED_KEYS, ['think', 'ok', 'sorry']);
  for (const lang of ['fr', 'en', 'de', 'it']) for (const k of STORED_KEYS) assert.ok(PHRASES[lang][k]?.length > 3, `${lang}/${k}`);
});

test('the file names fit the robot (under 30 bytes, plain letters) and are recognised as ours', () => {
  for (const k of STORED_KEYS) {
    const n = storedName(k);
    assert.ok(new TextEncoder().encode(n + '\0').length <= 30, n);
    assert.ok(isMine(n), n);
  }
  assert.equal(isMine('draw_e8be9317.py'), false, 'the lab\'s files are never touched');
  assert.equal(isMine('sound.mp3'), false);
});

test('the plan lists the three phrases, the thinking sound first, in the chosen language', () => {
  const p = storedPlan('en');
  assert.deepEqual(p.map((x) => x.key), ['think', 'ok', 'sorry']);
  assert.equal(p[0].name, storedName('think', 'en'));
  assert.notEqual(storedName('ok', 'en'), storedName('ok', 'fr'), 'another language is another file');
  assert.notEqual(storedName('ok'), 'vc_ok.mp3', 'the file of the first wording is not taken for this one');
  for (const k of STORED_KEYS) assert.ok(isPhrase(storedName(k)) && isPhrase(`vc_${k}.mp3`));
  assert.equal(p[1].text, "Okay, I'm on it!");
});

test('the Python played on the robot calls play_from_file with the name and waits for the end', () => {
  const s = playScript('vc_think.mp3');
  assert.match(s, /snd\.play_from_file\('vc_think\.mp3'\)/);
  assert.match(s, /play_completed\(\)/);
  assert.match(s, /< 15000/);
  assert.throws(() => playScript("x'); import os; ('"), /Unsuitable/);
});

test('the play script tries again while the loading chime still plays, clears the chime\'s "finished" flag, and compiles', async () => {
  const { spawnSync } = await import('node:child_process');
  const s = playScript('vc_think.mp3');
  assert.match(s, /except RuntimeError:/);
  assert.match(s, /> 1500/);
  // the flag is read once (and ignored) between the start of the sound and the wait for its end
  assert.ok(s.indexOf("break") < s.indexOf('snd.play_completed()\n') && s.indexOf('snd.play_completed()\n') < s.indexOf('while (not snd.play_completed())'));
  const r = spawnSync('python3', ['-I', '-c', 'import sys; compile(sys.stdin.read(), "s", "exec")'], { input: s });
  if (r.error) return; // no python3 here
  assert.equal(r.status, 0, String(r.stderr));
});
