// Piper's phonemizer (piper_phonemize.wasm) numbers phonemes with ONE table of 157 symbols, whatever the voice. Each voice
// keeps the same ids but knows only some of them (siwis-low, kerstin-low, riccardo-x_low: 130; siwis-medium and the English
// ones: 154). Real Piper skips a phoneme its voice does not know; the web library feeds every id to the network, which then
// stops with "Gather ... indices element out of data bounds" (seen 2026-12-21 on fr_FR-siwis-low for most sentences).
export function knownIds(voiceConfig) {
  return new Set(Object.values(voiceConfig.phoneme_id_map).flat());
}

// ids: array of numbers or bigints -> array of the same kind with unknown ids removed.
export function keepKnown(ids, known) {
  return Array.from(ids).filter((i) => known.has(Number(i)));
}
