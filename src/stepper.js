// Step by step: the gate of the trace (see trace.js). While it is on, every operation waits until "next" is pressed. Two operations can wait at
// the same time (the robot says "Je réfléchis" while the Brain writes): they are let through one by one, in the order they arrived.
export function createStepper({ onChange } = {}) {
  let on = false;
  const queue = [];                                     // { span, resolve }
  const changed = () => onChange?.({ on, pending: queue[0]?.span ?? null });
  return {
    gate(spec, span) {
      if (!on) return Promise.resolve();
      return new Promise((resolve) => { queue.push({ span, resolve }); changed(); });
    },
    next() { queue.shift()?.resolve(); changed(); },
    set(value) {
      on = !!value;
      if (!on) queue.splice(0).forEach((q) => q.resolve());
      changed();
    },
    get on() { return on; },
    get pending() { return queue[0]?.span ?? null; },
  };
}
