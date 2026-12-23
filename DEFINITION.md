# Thymio 3 voice assistant — global definition (version 2)

Draft of 2026-12-21, rewritten after Francesco's correction: **the goal is to teach how a language model that works by voice really works.** The first version described only the assistant; it was wrong about the purpose.
Everything marked **(decision)** is yours to settle; each has a proposal. Facts come from the benchmark `thymio3-voice` (measured on your Mac, with your robot) and are marked *measured*, *estimated* or *to verify*.

## 1. Purpose

One application, two ways of using it, on the same engine:

1. **Assistant mode** — it just works: the child says "Thymio, …", the robot does it or answers. Only the useful functions, a calm screen.
2. **Transparent mode** — the same thing, but you *see* it all, explained so that **a child of 10 can follow**:
   - **A. Loading and memory** — how the models (the "weights") come from the internet, where they are kept, how much memory each module takes, what each module is for.
   - **B. Operation** — what is done, in which order, how long each operation takes and how much work it is; it can be run **step by step**.

All of it through a graphical interface (pictures, bars, a path the sentence travels), with a **settings panel like the other apps** (Paramètres, key `D`, language, light/dark theme, shortcuts, link with the robot).

It is a teaching tool first; a working assistant second, and the working assistant is also the best demonstration.

## 2. Who, where

- **Users:** children of about 10 to 14 with a teacher or a parent who explains; also a teacher alone, preparing a lesson. French first, then English, German, Italian (as the other apps).
- **Setting:** one computer (laptop, possibly on a projector), its microphone, one robot next to it, a classroom that is not silent.
- **Not in version 1:** tablets and phones (the models need WebGPU, the robot needs Web Bluetooth), several robots, several children talking at once, accounts.

## 3. What a child lives

**Assistant mode.** The teacher opens the page, it loads the models (first time about 1.5 GB, then from the browser's storage), **Connect the robot**, **Listen**. The state is always visible (*waiting for "Thymio"* …). The child says "Thymio, avance jusqu'au bord de la table": the robot says "Je réfléchis", then "D'accord, je m'en occupe !", then does it. "Thymio, comment tu t'appelles ?" → the robot answers aloud. The child speaks **one sentence that begins with the name** — an order or a question. "Thymio" alone gives nothing to do (the page says so); the one thing kept is this: if the child pauses after "Thymio" and the voice detector cuts the sound in two, the next sentence that starts within a few seconds (setting, 3 s) is the order — nothing waits, a complete sentence is handled at once, and nothing said later can be triggered by accident. Sentences without the name are ignored. The robot's centre button always stops it.

**Transparent mode.** The same, seen from inside. **Changed 2026-12-22 (Francesco, after trying it): technical names and icons — no body parts, no "team"; on screen one box per *operation*, in the order they happen, read from left to right (a module appears each time it works).** The modules behind those operations:

| Module | What it does | In the engine |
|---|---|---|
| Microphone | samples the sound, 16 kHz | microphone |
| Détection de voix (VAD) | cuts the signal into segments | Silero voice detector |
| Transcription (STT) | segment → text | Whisper |
| Mot-clé | does it start with "Thymio"? | `wake.js` |
| Modèle de langage (LLM) | writes a program or an answer, token by token | Qwen2.5 Coder 1.5B |
| Vérification | only allowed instructions pass | `pyscript.js` |
| Synthèse vocale (TTS) | text → waveform | Piper |
| Encodage (MP3) | compresses the audio | MP3 encoder |
| Transmission | to the robot | Bluetooth LE |
| Robot | runs the program, plays the sound | Thymio 3, MicroPython |

The last attempts are **kept and stacked** (newest first), each open to inspection and replay whatever happens afterwards; room noise (no keyword) never pushes them out. The graph shows **time as the length** of a line and **estimated computing power as its thickness**. Sections 4 and 5 below were written before these changes: where they differ, this section counts.

## 4. Transparent mode — A. Loading and memory

A screen "**The team and its memory**": one card per module (Ears, Reader, Brain, Mouth, and the Body), each with:

- **A picture and a role in one or two sentences** ("The Reader listens to a sentence and writes what it heard. It knows 99 languages; it does not understand what it writes.").
- **Where it comes from, and the journey of its weights** drawn as a path: *the internet* → *the browser's storage on the disk (stays when the page is closed)* → *the memory of the graphics chip (where it is used; gone when the page is closed)*. Each stage a bar filling in megabytes, with the time it took. Where the machine has one memory for everything (Apple chips) it says so.
- **Its size in each place** (download, disk, memory), in megabytes, and what it is made of in one line ("about 244 million numbers: the ears-part kept in full, the writing-part squeezed to 4 bits each").
- **A "who takes the most?" picture** (a stacked bar or a set of boxes whose sizes are proportional) for the whole page: disk, graphics memory, ordinary memory, robot.
- **The robot as a place too:** its own storage holds the sounds sent by the page (`vc_*.mp3`, with sizes) and its memory holds the program being run.
- **Buttons:** *load*, *forget this module* (empties its storage), *load a smaller / bigger one* (Whisper tiny/base/small; the Brain in two sizes) — **the point is to see what changes**.
- A short **"Did you know?"** under each card (e.g. "To write one word, the Brain reads all of its 830 MB of numbers once").

### What the browser can really tell us (honest list)

| What | How | Status |
|---|---|---|
| Download size and progress per file | callbacks of the two libraries | exact |
| What is stored on the disk, per module | list the entries of the browser's cache (`transformers-cache`, `webllm/model` …), sum their sizes; total from `navigator.storage.estimate()` (1531 MB in caches today) | exact |
| Graphics memory per module | wrap `GPUDevice.createBuffer` / `destroy` before anything loads and count live bytes, module by module (WebLLM also announces the size it needs: 1630 MB for the Brain) | counted by us, *to verify* |
| Ordinary memory (JavaScript + WebAssembly) | `performance.measureUserAgentSpecificMemory()` (needs the page isolated: it is) | the call was refused inside the Claude pane (SecurityError); *to verify* in Chrome; fallback: JavaScript heap only |
| Number of numbers in each model (parameters) | read from the model's configuration | exact |
| The robot's stored files and sizes | the file listing of the robot | exact (already used) |

## 5. Transparent mode — B. Operation

A screen "**The journey of a sentence**", shown as a path of stations with one **lane per place** under it (the page's graphics chip, the page's processor, the Bluetooth link, the robot). Each operation is a block on its lane; time runs left to right; blocks that happen at the same time overlap (e.g. the robot says "Je réfléchis" while the Brain is writing).

Each operation, when clicked or reached in step mode, shows a **card**: what it does in plain words, its **number** (1, 2, 3 … the order), where it runs, **how long**, **how much work**, **how much memory it touches**, and **the thing it produces**, drawn:

| # | Operation | What the child sees |
|---|---|---|
| 1 | Listening | the wave of the sound as it arrives; a band shows when the detector thinks someone speaks |
| 2 | Cutting a sentence | the sentence marked on the wave; the 0.9 s of silence that ends it |
| 3 | Turning sound into a picture | the "spectrogram" Whisper actually looks at (*to verify* that the library lets us read it) |
| 4 | Reading (Whisper) | the words appearing |
| 5 | Is it for me? | "Thymio" lit up in the words, or "not for me" |
| 6 | Preparing the question for the Brain | the instructions, the examples and the question, cut into **small pieces** (tokens) shown as coloured chips with their count (981 in the benchmark) |
| 7 | The Brain reads everything | a bar: the time spent reading the 981 pieces at once (measured: ≈ 1 s the first time) |
| 8 | The Brain writes, **one piece at a time** | the program appearing piece by piece, and at each piece **the five candidates and their chances** as bars (WebLLM can return them, `top_logprobs`); the chosen one lights up |
| 9 | Checking | each word of the program ticked against the list of what is allowed; a refusal in red with the reason |
| 10 | (Question) Voice | the answer text becomes a sound wave (Piper) |
| 11 | (Question) Making the small sound file | the size before and after (MP3, 16 kbit/s) |
| 12 | Sending to the robot | a progress bar over the Bluetooth link (4.2 KB/s measured) — the reason the answer is made small |
| 13 | The robot acts | its lights, its movement, a timeline from the robot's own messages |

### How "how much work" is shown (honest)

The browser cannot say "this operation used 37 % of the chip". What it can say:

- **Time** of each operation: exact (page side). The robot's side comes from its messages and has an uncertainty of a few tenths of a second (measured in the benchmark: the page is busy and reads them late).
- **Where it runs**: the graphics chip, the processor, the Bluetooth link, the robot's own computer.
- **Amount of calculation, estimated**: about 2 × (number of numbers in the model) × (number of pieces processed). Always labelled *estimated*, with the formula one click away. Example: reading 981 pieces with 1.5 billion numbers ≈ 3 000 billion small calculations. Divided by the time, it gives the **speed reached** (calculations per second), which also lets one *see* that reading 981 pieces at once is much faster per piece than writing them one by one.
- **Memory read**: for each piece the Brain writes, it reads all its weights once (≈ 830 MB): at 28 pieces per second ≈ 23 GB/s. This is *the reason* writing is slow, and it is a number the page can compute.
- **How hot the processor is**, only as a coarse light (nominal / fair / serious / critical) from the browser's *Compute Pressure* (it exists in Chrome; there is nothing equivalent for the graphics chip).

### Step by step

- **Live step mode:** the engine stops **before each operation**; the child presses *Next* (or Space) to let it run; the card shows what is about to happen and what it will need. The microphone is not heard while stopped.
- **Replay:** after any sentence, *Replay* shows the same journey again, slowly, from what was recorded (also forward/back by step, and a speed slider). This is what a teacher will use with a class.
- **Play all:** back to normal speed, the timeline filling in.

## 6. How it works (engine)

```
microphone → Ears (voice detector) → one sentence → Reader (Whisper) → Name check ─ no → ignored
                                                                             └ yes → Brain (program or answer) → Checker → robot runs it
                                                                                                          └ answer → Mouth (voice → MP3) → robot plays it
```

- **One pipeline, instrumented.** Every operation is a *span*: `{id, number, station, name, device, start, end, bytes touched, calculation estimate, inputs, outputs}` written to a **trace** by one small module (`trace.js`). The assistant view ignores most of it; the transparent views *are* the trace (live, or replayed). Building this first means nothing has to be added to the engine afterwards.
- **Gates.** Before each span the engine calls `await gate(span)`: free in normal mode, waits for *Next* in step mode.
- **One thing at a time.** While a sentence is being handled new sentences are ignored (a light signal tells why). The microphone is paused while the robot makes a sound, so it does not hear itself.
- **Program safety** (from the benchmark): every name checked against a list, limited length, 30 s limit, centre button; the robot never keeps running by itself.
- **Everything local.** No audio or text leaves the computer; the network is used to load the page and to download the models once.

## 7. Settings panel (like the other apps)

Same pattern as `thymio3-learn` / `thymio3-draw` (React, `i18n.js` fr/en/de/it, `store.js`, Settings and Help components, folded sections, key `D`). It holds **all** settings:

| Section | Settings |
|---|---|
| **General** | language of the interface · light / dark theme · mode (Assistant / Transparent) · shortcuts list · QR code of the page for another computer |
| **Listening** | sensitivity of the voice detector · silence that ends a sentence (0.9 s) · sound kept before the voice (0.4 s) · shortest sentence (0.4 s) · wake word on/off · pause the microphone during the robot's sounds |
| **Models** | speech model (tiny / base / small) · language model · voice (Piper voices) · where to run (auto / graphics chip / processor) · MP3 quality for the robot |
| **Answers** | answer questions aloud · show the program · the stored robot sounds (store / replace / delete `vc_*`) |
| **Robot** | connection, firmware, battery, link log, test of the link · the 30 s limit |
| **Transparent mode** | live step mode on/off and which operations stop · level of detail (*story* for a child, *numbers*, *expert*) · speed of replay · show estimates and formulas |
| **Data** | export the sentences (text, program, timings; never sound) · erase everything stored · reset to defaults |

## 8. What is measured, estimated, to verify

| | |
|---|---|
| *Measured* | Whisper small writes the right words where base failed ("si tu es" → "situé"), 1.1 s for a 3 s clip; the Coder 1.5B model writes the right program for 9 of 9 test sentences (0.7–1.2 s warm, 2.2 s cold, ≈ 28 pieces per second, prompt 981 pieces), a spoken answer in 0.3–0.9 s; robot upload 4.2 KB/s; first movement 8.7 s after the end of the sentence (first run, with the thinking sound, the stored answer and the upload); a script load plays a 0.23 s chime; caches hold 1.5 GB on this Mac; Whisper small 586 MB, the Brain ≈ 830 MB on disk and 1630 MB in graphics memory. |
| *Estimated* | amount of calculation by the formula above; 3–5 s extra for a spoken answer; 9 s or more on a school laptop. |
| *To verify* | how Whisper writes "Thymio" in a child's voice; false wake-ups in a class; whether the microphone hears the robot's speaker; graphics memory per module by wrapping `createBuffer`; ordinary memory call outside the Claude pane; the Whisper spectrogram and token candidates through transformers.js; showing the Brain's pieces as chips (needs its tokenizer, a few MB more); the Compute Pressure light in Chrome. |

## 9. Safety, privacy

No audio or text leaves the computer; the page shows that it is listening (its state line and the browser's microphone indicator) and one button stops listening. Audio is not stored. Export is explicit and never contains sound. The robot cannot be left running (30 s, centre button). The help states that the edge sensor cannot tell a table edge from a black line.

## 10. Building blocks

- **Stack:** React 19 + Vite, `i18n.js`, `store.js`, as `thymio3-learn` and `thymio3-draw` (so the settings, the help, the QR share and the theme can be taken from them). Port 5183, same as the benchmark (they share the browser's stored models; run one at a time).
- **Reused from the benchmark (copied, tested):** speech to text, the model call with program/answer prompts and checkers (`pyscript.js`, `directions.js`, `numbers.js`, `chat.js`), the robot link and script (`robot.js`, `script_mode.py`, stored sounds), the voice and MP3 (`tts.js`, `mp3.js`, `firmware-audio.js`).
- **New:** `trace.js` (spans, gates, replay), `listen.js` (Ears), `wake.js` and `session.js` (written, untested), `memory.js` (what is where, how much), `work.js` (the estimate formulas and parameter counts), the views (Map, Team and memory, Journey and timeline, Step controller), the texts of the explanations in four languages (French first, written for a 10-year-old).

## 11. Steps (each can be tried before the next)

1. **The trace and the listening** — engine skeleton with spans and gates; microphone → sentences → Whisper → "Thymio" found or not; a plain page that lists the spans and the decision. Tried on audio files, then in the room. *(Built and tried 2026-12-21: in the pane on recordings, then by the user with a real microphone: works.)*
2. **The chain, assistant mode complete** — orders and questions to the model and the robot, one thing at a time, microphone paused during the robot's sounds; the calm assistant screen. *(Built 2026-12-21, tried in the pane on typed sentences and a recording, without a robot; the robot part is the benchmark's tested code, not yet tried in this app.)*
3. **Transparent A: the team and its memory** — module cards, the path of the weights, disk/graphics/ordinary memory counted, the robot's storage, load/forget/smaller-bigger. *(Built 2026-12-22, tried in the pane with the small speech model and voice; texts in French only, to be corrected; not yet seen by the user or with a robot.)*
4. **Transparent B: the journey of a sentence** — the path with lanes, the cards of the 13 operations, estimates, live step mode, replay. *(Built 2026-12-22 together with a clean interface for both modes, after Francesco found that the transparent mode could not listen and the assistant was full of parameters: one round button in both modes, all parameters in a settings panel, stations map, operation card, lanes, step by step, replay, and the memory redrawn as four places. Interface in French. Tried in the pane with stand-ins for the three models; not with the real models, the microphone or the robot. Not done: the spectrogram, the token candidates.)* *(Reworked the same day after Francesco's test: technical terminology, a stack of kept attempts with replay, figures for every operation, power as line thickness. Tried in the pane with stand-ins.)*
5. **For a child** — pictures, the explanation texts in four languages, level of detail, help, settings polish.
6. **A real lesson** — a 10-year-old and a teacher try it; export, correct what confuses; tune the thresholds from what really happened.
7. **Publication** — a static page, a short manual, a QR code.

## 12. Decisions for you

1. **One app, two modes on the same engine** (Assistant / Transparent), rather than two apps. *Proposal: yes — the transparent mode then explains exactly the thing that is being used.*
2. **The picture for the child:** a map of stations a sentence travels through (Ears, Reader, Name check, Brain, Checker, Mouth, Body). Do you prefer another story (a factory, a relay race, a post office)? *Proposal: the map, drawn in our own simple SVG icons like the sibling apps.*
3. **Language of the explanations:** French first, written by me for you to correct, then English/German/Italian. *Proposal: yes.*
4. **"How much work":** time, place, an *estimated* number of calculations and the memory read, plus a coarse processor light; no percentage of the chip (impossible in a browser). *Proposal: yes, with the limits stated on screen.*
5. **Step by step:** live pause before each operation *and* replay of recorded sentences. *Proposal: both.*
6. **Real numbers inside the model** (showing a few actual weights, or a picture of a weight matrix): *Proposal: not in version 1* — we show the count of numbers, the memory they take, the pieces and the candidates for the next word. It can be a later "look inside" screen.
7. **Wake word** *(settled 2026-12-21)*: one sentence that begins with "Thymio" (Salut/Hé/Dis Thymio accepted); no waiting window for a complete sentence — the answer is never delayed by a wait. *Refined 2026-12-21 after the first robot test:* a short pause after the name cuts the sound in two ("Thymio" / the order), so after "Thymio" alone the next sentence that starts within 3 s (setting, 0 = off) is taken as the order; it costs no delay because nothing was to be done after the name alone, and nothing said later can become an order. "Thymio" alone does nothing (the page shows "heard the name, but no order"). The wake-word check is itself an operation shown in the journey. (An earlier draft had an 8 s window; it was dropped.)
8. **Computers:** Chrome or Edge on a laptop with a GPU; a weak school laptop is measured in step 6 (and then the Transparent mode shows *why* it is slow, which is a lesson in itself). *Proposal: yes.*

## 13. When is it good enough? (targets to be confirmed by measuring)

- **Assistant:** a clear sentence starting with "Thymio" is accepted 9 times out of 10 in a quiet room; fewer than one false wake-up in 10 minutes of class chatter; from the end of the sentence to the start of the movement about 6 s on your Mac; a misunderstood order never does anything but a short, stoppable movement.
- **Transparent:** a 10-year-old, with a teacher, can say after ten minutes **where the models are kept**, **why the first start is slow**, **which operation takes the longest and why**, and **that the robot's brain writes one piece at a time** — checked in step 6 with a real child, not by me.
