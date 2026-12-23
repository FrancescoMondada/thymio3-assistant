// Left and right in a child's sentence, in fr / en / de / it, in the order they are said. Shared by the fixed actions (motion.js: the sign
// of a turn) and the Python program mode (pyscript.js: the sign of each turn() the model wrote). A small model inverts them
// (2026-12-21: "Turn left" -> turn(-90) in English and German), the words of the sentence do not.
const WORDS = /\b(gauche|left|links|linke[rn]?|sinistra|droite|right|rechts|rechte[rn]?|destra)\b/giu;
// "right" that is not a direction ("all right", "right now": "tout droit" = straight ahead has no "droite" in it)
const NOT_A_DIRECTION = /\b(all right|that'?s right|right now|right away|right in front|right there|right here|right behind)\b/giu;

// -> ['L', 'R', ...]
export function directionsIn(text) {
  const t = String(text ?? '').replace(NOT_A_DIRECTION, ' ');
  return [...t.matchAll(WORDS)].map((m) => (/^(gauche|left|link|sinistra)/i.test(m[1]) ? 'L' : 'R'));
}
