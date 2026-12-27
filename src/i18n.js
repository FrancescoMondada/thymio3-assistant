// The language of the interface: the one chosen in the settings, which is also the one the assistant listens and speaks in.
//
// The French sentence is the key: the code reads as before, and words.js gives each sentence in the other languages.
//   t('Batterie {n} %', { n: 80 })   translates and fills in
//   m('Capture')                     only marks a sentence kept in a table, to be translated where it is shown, with t(...)
//   later('Refusé : {why}', …)       a message that is kept (history, errors): said with now(...) in the language of the moment it is shown
// tests/i18n.test.js reads the sources and fails when a sentence has no translation.
//
// No React here (work.js and team.js use it, and they are tested with node alone).
import WORDS from './words.js';

export const UI_LANGS = ['fr', 'en', 'de', 'it'];
export const DICTIONARIES = Object.fromEntries(['en', 'de', 'it'].map((lang, i) => [lang, Object.fromEntries(WORDS.map((row) => [row[0], row[i + 1]]))]));
// how numbers and hours are written (German and Italian as in Switzerland, where the schools are)
const LOCALES = { fr: 'fr-CH', en: 'en-GB', de: 'de-CH', it: 'it-CH' };

let current = 'fr';
export const uiLang = () => current;
export function setUiLang(lang) {
  current = UI_LANGS.includes(lang) ? lang : 'fr';
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}

export const m = (french) => french;

const fill = (text, params) => (params ? text.replace(/\{(\w+)\}/g, (whole, key) => (params[key] === undefined ? whole : String(params[key]))) : text);
export function t(french, params) {
  return fill(DICTIONARIES[current]?.[french] ?? french, params);
}

// is it "several"? French says "0 ligne", the three others "0 lines"
export const later = (french, params) => ({ french, params });
// plain strings (messages of the browser or of the robot) pass through
export function now(message) {
  if (!message?.french) return message;
  const params = message.params && Object.fromEntries(Object.entries(message.params).map(([key, v]) => [key, typeof v === 'number' ? num(v, { digits: 1, min: 1 }) : v]));
  return t(message.french, params);
}

export const several = (n) => (current === 'fr' ? n >= 2 : n !== 1);

export const locale = () => LOCALES[current];
// a number as it is written in the language (French here: a decimal comma, whatever the computer's own tables say)
export function num(n, { digits = 0, min = 0 } = {}) {
  const text = n.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: min });
  return current === 'fr' ? text.replace('.', ',') : text;
}
