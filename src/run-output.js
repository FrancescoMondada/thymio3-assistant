// What a script prints comes over Bluetooth in its own time. The firmware (ble_stdout_task in main/ble_spp.c) sends printed text when 100
// bytes are waiting, otherwise only ONE SECOND after the last line. A short script that prints and ends at once is therefore heard after its
// end: the page must not stop listening too soon. The robot program ends with a line that is long (sent at once) and says "vc:fin".
export const FLUSH_WAIT_MS = 1600;                 // the firmware's second, and the way through the air
const SHORT_WAIT_MS = 250;                         // (an error text may follow the end notice)

// Watches one script: what it prints (`thymio-std-out-values` events) and its end (`thymio-python-execution-status` false).
// -> { ended: Promise<{ endAt, out }>, stop() }   endAt: null when no end was reported within maxMs. `endMark`: a RegExp that the last line
// matches; without it the page waits SHORT_WAIT_MS after the end.
export function watchOutput(target, maxMs, { onOut, endMark = null, now = () => performance.now() } = {}) {
  let out = '', endAt = null, release, closing = null;
  const ended = new Promise((resolve) => { release = resolve; });
  const closeIn = (ms) => { clearTimeout(closing); closing = setTimeout(release, ms); };
  const onOutEvent = (e) => {
    const t = String(e.detail ?? '');
    out += t;
    onOut?.(t, now());
    if (endAt !== null && endMark?.test(out)) closeIn(SHORT_WAIT_MS);
  };
  const onStatus = (e) => {
    if (e.detail !== false || endAt !== null) return;
    endAt = now();
    closeIn(endMark && !endMark.test(out) ? FLUSH_WAIT_MS : SHORT_WAIT_MS);
  };
  const timer = setTimeout(release, maxMs);
  const stop = () => {
    clearTimeout(timer); clearTimeout(closing);
    target.removeEventListener('thymio-std-out-values', onOutEvent);
    target.removeEventListener('thymio-python-execution-status', onStatus);
  };
  target.addEventListener('thymio-std-out-values', onOutEvent);
  target.addEventListener('thymio-python-execution-status', onStatus);
  return { ended: ended.then(() => { stop(); return { endAt, out: out.trim() }; }), stop };
}
