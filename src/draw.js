// What the pictures are made of (no React here, so that it is tested).

// the outline of a sound: `n` bars, each the loudest point of its part, between 0 and 1
export function envelope(audio, n = 96) {
  const out = [];
  if (!audio?.length) return out;
  const step = audio.length / n;
  let max = 0;
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (let j = Math.floor(i * step), end = Math.min(audio.length, Math.ceil((i + 1) * step)); j < end; j++) peak = Math.max(peak, Math.abs(audio[j]));
    out.push(peak);
    max = Math.max(max, peak);
  }
  return out.map((v) => (max > 0 ? Math.round((v / max) * 100) / 100 : 0));
}

// The time axis of a journey: the moments where nothing happens (waiting for the "Next" button, above all) are squeezed to `gap` ms, so that the
// blocks stay readable. spans: [{ start, end }]. -> { length, at(time) -> position between 0 and length }
export function squeeze(spans, gap = 60) {
  const parts = [];                                      // the busy stretches, merged: { from, to, offset }
  for (const s of [...spans].filter((x) => x.start != null).sort((a, b) => a.start - b.start)) {
    const to = Math.max(s.end ?? s.start, s.start);
    const last = parts.at(-1);
    if (last && s.start <= last.to) last.to = Math.max(last.to, to);
    else parts.push({ from: s.start, to });
  }
  let length = 0;
  for (const [i, p] of parts.entries()) {
    if (i) length += Math.min(gap, p.from - parts[i - 1].to);
    p.offset = length;
    length += p.to - p.from;
  }
  return {
    length,
    at(t) {
      let pos = 0;
      for (const p of parts) {
        if (t < p.from) break;
        pos = p.offset + Math.min(t, p.to) - p.from;
      }
      return pos;
    },
  };
}
