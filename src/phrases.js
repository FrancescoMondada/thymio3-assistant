// The robot's three phrases are written on it by themselves: as soon as the robot is connected and the voice is loaded, whichever comes last.
// Writing them stops whatever runs on the robot, so it waits for the end of an order (`idle`), and an order that comes meanwhile waits for the
// end of the writing (`writing`, which is only set once it has really begun: the two can never wait for each other).
export function createPhraseKeeper({ needed, idle, write }) {
  let writing = null;
  async function store() {
    await idle();
    writing ??= Promise.resolve().then(write).finally(() => { writing = null; });
    return writing;
  }
  return {
    store,                                                        // writes them in any case (the button)
    async check() { if (!needed()) return; await idle(); if (needed()) await store(); },
    get writing() { return writing; },
  };
}
