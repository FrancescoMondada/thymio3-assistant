# Thymio 3 voice assistant — global definition (version 3)

First written 2026-12-21, after Francesco's correction: **the goal is to teach how a language model that works by voice really works.** Brought up to date 2026-12-27 to describe the application as it is; what is planned but not built is marked **not built**.
Facts come from the application and from the benchmark `thymio3-voice` (measured on the author's Mac, with a real robot) and are marked *measured*, *estimated* or *to verify*.

## 1. Purpose

One application, two ways of using it, on the same engine:

1. **Assistant mode** — it just works: the child says "Thymio, …", the robot does it or answers. Only the useful functions, a calm screen.
2. **Transparent mode** — the same thing, but you *see* it all, explained so that **a child of 10 can follow**:
   - **A. Models and memory** — how the models (the "weights") come from the internet, where they are kept, how much room each one takes, what each one is for.
   - **B. Operation** — what is done, in which order, how long each operation takes and how many calculations it needs; it can be run **step by step**.

As in the other Thymio 3 apps: the **settings** open from the application's icon (top left, or key `D`), and the **robot** is connected top right, where its name, battery and firmware then show.

It is a teaching tool first; a working assistant second, and the working assistant is also the best demonstration.

## 2. Who, where

- **Users:** children of about 10 to 14 with a teacher or a parent who explains; also a teacher alone, preparing a lesson.
- **Languages:** the spoken language can be French, English, German or Italian. The interface is in French only (**not built:** English, German, Italian).
- **Setting:** one computer (a laptop with a GPU and Chrome or Edge, possibly on a projector), its microphone, one robot next to it, a classroom that is not silent.
- **Not in version 1:** tablets and phones (never tried: about 1.5 GB of models, WebGPU and Web Bluetooth), several robots, several children talking at once, accounts, showing actual weights or weight matrices inside a model.

## 3. What a child lives

**Assistant mode.** One round button: it loads the models (first time about 1.5 GB, then from the browser's storage), then listens; pressed again, it stops. The robot is connected with the button top right; the first time, the page offers to record three fixed sentences onto it. The state is always visible (*waiting for "Thymio"* …). The child says "Thymio, avance jusqu'au bord de la table": the robot says "Je réfléchis", then "D'accord, j'exécute ton ordre !", then does it. "Thymio, comment tu t'appelles ?" → the robot answers aloud. A question about what the robot perceives ("Tu vois un obstacle ?") is answered by a small program that reads the sensor and picks a sentence.

The child speaks **one sentence that begins with the name** ("Salut / Hé / Dis Thymio" too) — an order or a question. "Thymio" alone gives nothing to do (the page says so); the one thing kept is this: if the child pauses after "Thymio" and the voice detector cuts the sound in two, the next sentence that starts within a few seconds (setting, 3 s) is the order — nothing waits, a complete sentence is handled at once, and nothing said later can be triggered by accident. Sentences without the name are ignored. The robot's centre button always stops it.

**Transparent mode.** The same, seen from inside, with **technical names and icons** (no body parts, no "team"). The modules behind the operations:

| Module | What it does | In the engine |
|---|---|---|
| Microphone | samples the sound, 16 kHz | microphone |
| Détection de voix (VAD) | cuts the signal into segments | Silero voice detector |
| Transcription (STT) | segment → text | Whisper small |
| Mot-clé | does it start with "Thymio"? | `wake.js` |
| Modèle de langage (LLM) | writes a program or an answer, token by token | Qwen2.5 Coder 1.5B |
| Vérification | only allowed instructions pass | `pyscript.js` |
| Synthèse vocale (TTS) | text → waveform | Piper |
| Encodage (MP3) | compresses the audio | MP3 encoder |
| Transmission | to the robot | Bluetooth LE |
| Robot | runs the program, plays the sound | Thymio 3, MicroPython |

## 4. Transparent mode — A. Models and memory

The tab **Modèles et mémoire** shows four places side by side: **Internet** (to download once), **Disk** (the browser's storage: stays when the page is closed), **Memory** (graphics chip and ordinary memory: where the calculating happens; emptied when the page is closed) and **Robot** (its sound files and program). Each model (LLM, STT, TTS, and the small VAD) is a box as tall as the room it takes in each place; a box that is not there yet is drawn empty, and fills while it downloads.

Touching a box gives what the model does, in one or two sentences; its number of weights; the time to download it and to put it into memory; the memory it takes; and a **"Did you know?"** (e.g. to write one token, the language model reads all its weights). Buttons: choose a smaller or bigger one (or another voice), download or load it, delete it from the disk (with a confirmation) — **the point is to see what changes**. The robot's box lists its files and the last program it received.

### What the browser can tell (honest list)

| What | How | Status |
|---|---|---|
| Download size and progress per file | callbacks of the libraries | exact |
| What is stored on the disk, per model | the entries of the browser's caches, their sizes summed | exact |
| Graphics memory per model | every `GPUBuffer` made and destroyed is counted (`probe.js`) | counted by the page |
| WebAssembly memory | every block the page makes is counted | counted by the page |
| Ordinary memory of the page | `performance.measureUserAgentSpecificMemory()`, on demand | needs the page "isolated": it is on the local server, not on GitHub Pages |
| Number of weights | the makers' figures; the language model's own file is counted; the voice from its file size | exact or *estimated* |
| The robot's files and sizes | the file listing of the robot | exact |

On Apple chips the page says that graphics memory and ordinary memory are the same.

## 5. Transparent mode — B. Operation

At the top of the transparent mode, a small **counter of calculations** since the page was opened, running while the microphone is open, in three parts: **listening** (sound processing and voice detection), **wrong detections** (reading sounds that were not for Thymio) and **useful** (the sentences said to it). Touching it gives what each means, the comparison with the robot, and a reset.

The tab **Analyse du traitement**. Each sentence is an **attempt**, kept in a stack (newest first, 20 at most while the page is open). Segments without the keyword are shown too (a box hides them); they are counted apart and never push an attempt out. A new order or question opens by itself; the attempt being looked at stays open, whatever arrives.

An open attempt shows:

- the **total** number of calculations, and how long Thymio would have to avoid obstacles to make as many;
- **one box per operation, in the order they happen, read from left to right** (a module appears each time it works; `∥` = at the same time);
- the **card** of the chosen operation: what it does in plain words, its number, where it runs, how long, how many calculations, and **the thing it produces**, drawn;
- a **graph** with one lane per place (microphone, processor, graphics chip, Bluetooth, robot): the length of a line is its time, its thickness the calculations per second (transmission and robot are hatched);
- a **table** of the operations.

| Box | What the child sees on its card |
|---|---|
| Capture | the wave of the sound |
| Découpage | the segment, and the number of 32 ms windows analysed |
| Transcription | the words; calculations to listen (always 30 s) and to write |
| Mot-clé | the words, with "Thymio" lit up, or not |
| Je réfléchis | the stored sentence the robot plays while the model works |
| Code | the program, **one token at a time**; tokens read and written |
| Vérification | each line of the program; a refusal in red with the reason |
| Réponse (a question) | the answer, token by token |
| Synthèse | the sound wave of the voice |
| Encodage | the size before and after (MP3, 16 kbit/s) |
| Envoi du programme / du son | size, time and rate over Bluetooth — the reason the sound is made small |
| Exécution / Lecture | the program run, or the sound played (by the robot, else by the computer) |
| Je ne sais pas | the sentence said when a program is refused |

**Not built:** the spectrogram Whisper looks at; the five candidates for each token and their chances.

### How "how many calculations" is shown (honest)

A browser cannot count what the chip does, so the number is **estimated** (`work.js`) from the published layout of each network. **One calculation = one multiplication or one addition.** It is said as "390 milliards de calculs", and compared with a simple machine operation, on the same robot: how long Thymio would have to **avoid obstacles** to make as many (its firmware behaviour is a tiny network, about 40 calculations 10 times a second). *(Changed 2026-12-27: the earlier "by hand" comparison made little sense.)*

| Operation | How it is counted | Order of magnitude |
|---|---|---|
| Découpage (Silero) | layers read from the network's file | 43 million per second of sound |
| Transcription (Whisper small) | 30 s of listening whatever the segment (convolutions, layers, attention), then each token written | 390 billion per segment, even for a noise |
| Language model (1.5B) | each token read (without the token table) or written (all weights), plus attention to the tokens before | 2.7 billion per token read, 3 to 4 billion per token written |
| Voice (Piper) | layer by layer, from the training code; the network works at finer and finer steps | 3 to 5 billion per second of speech |
| Capture, MP3 | signal processing, no network: very rough | millions per second of sound |

Nothing is counted for the keyword and the check (next to nothing), nor for Bluetooth and the robot. The card of the language model also gives how many bytes of weights are read again each second while it writes: the reason writing is slow.

- **Time** of each operation is measured on the page side. The robot's side comes from its messages and is uncertain by a few tenths of a second.
- **Not built:** a light for the load of the processor.

### Step by step and replay

- **Pas à pas:** the engine stops **before each operation**; *Suivant* (or Space) lets it run. The microphone is not listened to meanwhile.
- **Rejouer:** after a sentence, its operations are gone through again one by one from what was recorded; arrows go forward and back. **Not built:** a speed slider.

## 6. How it works (engine)

```
microphone → voice detector (VAD) → one segment → Whisper → keyword? ─ no → ignored
                                                                   └ yes → language model (program or answer) → check → robot runs it
                                                                                                   └ answer → voice (TTS) → MP3 → robot plays it
```

- **One pipeline, instrumented.** Every operation is a *span* (`{id, sentence, number, station, name, device, model, start, end, status, inputs, outputs, …}`) written to a **trace** (`trace.js`). The assistant view ignores most of it; the transparent views *are* the trace, live or replayed. The calculations are worked out from the spans when they are shown.
- **Gates.** Before each operation the engine waits at a gate: free in normal mode, held until *Suivant* in step mode.
- **One thing at a time.** While a sentence is being handled a new one is not read ("busy"). The microphone is muted while the robot or the computer makes a sound, so it does not hear itself.
- **Program safety** (from the benchmark): every name checked against a list, limited length, 30 s limit, centre button; the robot never keeps running by itself.
- **Everything local.** No audio or text leaves the computer; the network is used to load the page, the voice runtime and the models.

## 7. Settings panel

It opens from the application's icon (top left) or with key `D`.

| Section | What is there |
|---|---|
| At the top | spoken language · light / dark / automatic · show the program (Assistant mode) · QR code of the public page (generic, and iOS · Bluefy) |
| Robot | when connected: battery and firmware, stop the robot, the three stored sentences (record, reread, delete old test sounds) |
| Modèles | speech model (tiny / base / small), language model, voice engine and voice; load |
| Écoute | silence that ends a sentence, sound kept before the voice, shortest sentence, sensitivity, pause allowed after "Thymio" alone |
| Essayer sans parler | test sentences, a recorded file |
| Journal des phrases | what was heard, the decision, the program, the durations |

The robot is **connected from the top bar**, not from here. Only the mode, the tab, the appearance and "show the program" are remembered after the page is closed.

**Not built:** interface language, help, level of detail, speed of replay, export, reset to defaults.

## 8. What is measured, estimated, to verify

| | |
|---|---|
| *Measured* (benchmark) | Whisper small writes the right words where base failed ("si tu es" → "situé"), 1.1 s for a 3 s clip; the Coder 1.5B model writes the right program for 9 of 9 test sentences (0.7–1.2 s warm, 2.2 s cold, ≈ 28 tokens per second, prompt 981 tokens), a spoken answer in 0.3–0.9 s; robot upload 4.2 KB/s; first movement 8.7 s after the end of the sentence (first run, with the thinking sound, the stored answer and the upload); a script load plays a 0.23 s chime; Whisper small 586 MB and the language model ≈ 880 MB on disk, 1630 MB of graphics memory for the latter. |
| *Estimated* | the numbers of calculations (§5); 3–5 s extra for a spoken answer; 9 s or more on a school laptop. |
| *To verify* | how Whisper writes "Thymio" in a child's voice; false wake-ups in a class; the colours of the ground one by one on the robot; the battery read at connection on the robot; the QR codes scanned by a second device; the models and the robot from the public address. |

## 9. Safety, privacy

No audio or text leaves the computer; the page shows that it is listening (its state line and the browser's microphone indicator) and one button stops listening. Audio is not stored: only a coarse outline of each wave, and the sentences as text, are kept in the page while it is open. The robot cannot be left running (30 s, centre button). The edge sensor cannot tell a table edge from a black line (**not built:** a help that says so).

## 10. Building blocks

- **Stack:** React 19 + Vite, a small store of its own (`store.js`). Local port 5183, the same as the benchmark (they share the browser's stored models; run one at a time). Published with GitHub Pages at every push to `main`.
- **From the benchmark (copied, tested there):** speech to text, the model call with its program and answer prompts and checks (`llm.js`, `chat.js`, `pyscript.js`, `directions.js`), the robot link and script (`robot.js`, `py/script_mode.py`, `stored.js`), the voice and MP3 (`tts.js`, `mp3.js`, `firmware-audio.js`).
- **Written for the application:** `trace.js` (spans, gates, what is kept), `listen.js` (microphone and detector), `engine.js` and `chain.js` (the chain), `wake.js` and `session.js` (the keyword), `probe.js` and `inventory.js` (what is where, how much), `work.js` (the estimates), the views, and the texts of the explanations (`ops.js`, `team.js`).

## 11. Steps

1. **The trace and the listening** — *done 2026-12-21; tried with a real microphone.*
2. **The chain, assistant mode complete** — *done 2026-12-21; tried with a real robot.*
3. **Transparent A: models and memory** — *built 2026-12-22.*
4. **Transparent B: the journey of a sentence** — *built 2026-12-22, reworked after tries: technical names, a stack of attempts with replay, one box per operation, calculations in plain words and compared with the robot avoiding obstacles. Not built: spectrogram, token candidates.*
5. **For a child** — *partly: French explanations, a "how to start" box, figures in plain words. Not built: other languages, level of detail, help.*
6. **A real lesson** — a 10-year-old and a teacher try it; correct what confuses; tune the thresholds from what really happened. *Not done.*
7. **Publication** — *the public page, its QR code and slides for teachers (`docs/`) are there; a short manual is not written.*

## 12. When is it good enough? (targets to be confirmed by measuring)

- **Assistant:** a clear sentence starting with "Thymio" is accepted 9 times out of 10 in a quiet room; fewer than one false wake-up in 10 minutes of class chatter; from the end of the sentence to the start of the movement about 6 s on the author's Mac; a misunderstood order never does anything but a short, stoppable movement.
- **Transparent:** a 10-year-old, with a teacher, can say after ten minutes **where the models are kept**, **why the first start is slow**, **which operation takes the longest and why**, and **that the language model writes one token at a time** — checked in step 6 with a real child, not by me.
