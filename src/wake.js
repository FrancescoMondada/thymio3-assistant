// The wake word: "Thymio" at the start of what the speech recognition heard.
//
// Whisper writes the name in many ways ("Thymio", "Timio", "Timmy O", "Tymio", "Ti mio"…), so the test is on the sound: the first words
// are written the way they are said ("th" -> "t", "y" -> "i", doubled letters once) and compared with "timio" allowing one mistake.
// The page logs what Whisper heard for every sentence, so this list can be completed with real recordings.

const WORD = 'timio';
// Words that may come before the name: "Salut Thymio", "Hé Thymio", "Dis Thymio", "Hello Thymio"…
const GREETING_WORDS = ['salut', 'he', 'hey', 'ohe', 'oh', 'dis', 'ok', 'okay', 'bonjour', 'coucou', 'hello', 'hi', 'hallo', 'ciao', 'ehi', 'eh', 'ah'];

export function sound(word) {
  return String(word).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ph/g, 'f').replace(/th/g, 't').replace(/y/g, 'i').replace(/(.)\1+/g, '$1');
}

// (compared in their written-as-said form: "hello" and "hallo" lose their double letter like everything else)
const GREETINGS = new Set(GREETING_WORDS.map((w) => sound(w)));

export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// Whisper small on a real child's voice also wrote "Timur" (two mistakes away): spellings heard on real recordings are listed here, one by one,
// rather than allowing two mistakes for every word (that would let "timide" through).
const HEARD = new Set(['timur', 'timor', 'timon']);
const nameSound = (s) => s.length >= 4 && s[0] === 't' && (distance(s, WORD) <= 1 || HEARD.has(s));
// Whisper sometimes writes the greeting and the name as ONE word: "Salut Thymio" -> "Salutimeo" (the two t's become one), "Hello Thymio" -> "Hellotimio".
// A greeting of at least three sounds, followed by the name (the t of the greeting may be the t of the name).
const glued = (s) => [...GREETINGS].some((g) => g.length >= 3 && s.length > g.length && s.startsWith(g) && (nameSound(s.slice(g.length)) || (g.endsWith('t') && nameSound('t' + s.slice(g.length)))));
const isName = (w) => { const s = sound(w); return nameSound(s) || glued(s); };

// text -> { found, command, name }: `command` is what follows the name (original spelling, without the leading punctuation).
export function findWake(text) {
  const src = String(text ?? '');
  const words = [...src.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: m[0], start: m.index, end: m.index + m[0].length }));
  // the name is the first word, or the second/third after a greeting; it may be heard as two words ("Ti mio", "Tim io")
  for (let i = 0; i < Math.min(3, words.length); i++) {
    if (i > 0 && !words.slice(0, i).every((x) => GREETINGS.has(sound(x.w)))) break;
    let end = null;
    if (isName(words[i].w)) end = words[i].end;
    else if (words[i + 1] && isName(words[i].w + words[i + 1].w)) end = words[i + 1].end;
    if (end != null) {
      const command = src.slice(end).replace(/^[\s,;:.!?\-–—…'"»«]+/u, '').trim();
      return { found: true, command, name: src.slice(words[i].start, end) };
    }
  }
  return { found: false, command: String(text ?? '').trim(), name: null };
}
