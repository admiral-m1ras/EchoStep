# EchoStep — The Chamber of Balance

EchoStep is an accessible 3D puzzle game about algebra, running in the browser. In a floating observatory above an ocean of clouds, the player restores equilibrium to an ancient-future balance by transforming linear equations. Every step is checked by an exact math engine, narrated as *what changed* ("six was subtracted from both sides"), and reflected in the world. The whole game can also be played with the screen dark, by ear and keyboard alone.

Built for **Ryze Hacks 2026** — track: *Accessible Education*.

**Demo video (2:46):** https://youtu.be/hvNIw17WeVc
**Play:** https://echostep-49ln.vercel.app · **Code:** https://github.com/admiral-m1ras/EchoStep

---

## The problem

Most algebra tools are visual. A student who listens instead of looks — a blind or low-vision learner with a screen reader, for example — usually hears the *whole* equation again after every step and has to hold both versions in memory to work out what changed. That is the hard part of algebra (comparing two equations) made harder by the interface.

EchoStep's idea is to make the **transformation itself** audible: not "two x equals eight" again, but "six was subtracted from both sides; the equation remains balanced."

## Who it is for

- Blind and low-vision students learning to solve linear equations, with or without a screen reader.
- Sighted students who benefit from a physical model (the balance) and spoken explanations.
- Teachers who want a single tool that works the same way for both groups.

## Features

| Area | What it does |
| --- | --- |
| **The Chamber (3D world)** | A persistent Three.js environment behind every screen: floating stone island, great ring gate with rotating mechanical rings, colonnades, floating islands, distant mountains, a procedural cloud sea and sky, light shafts, dust, inlaid energy channels. Each chapter relights it (dawn, day, golden hour, storm, night). |
| **Title screen** | Cinematic menu over a slow establishing orbit: Begin, Quick experience, Continue, Chapters, Accessibility, Settings. Arrow keys + Enter. No intro to sit through. |
| **Transformation visualization** | Each step is shown as its reasoning on the physical balance, not just its result. Subtract 6 from `2x + 6 = 14`: the quantities involved glow, 14 regroups into 6 and 8, both groups of 6 dissolve together, the equation updates to `2x = 8`, and the same reasoning is spoken. Divide by 2: the x cubes and the 8 split into equal groups and one matching group stays on each side. Also add/subtract constants and x terms, multiply, multiply by zero, and one-sided steps (which end in a tilted scale). Whenever an animation could mislead (negatives, fractions, uneven division, anything that does not fit on the platforms) the symbolic view and plain narration are used instead. Any key or the Skip button ends it; W watches it again; reduced motion shows the final state but keeps the spoken reasoning. |
| **Quick experience** | A 60–90 second guided walk-through on the real game: try changing one side (and see why equality breaks), do it fairly, divide, then try the same kind of equation by ear. The guide only reacts to what the player actually does; nothing is scripted or simulated and no progress is recorded. |
| **Narration detail** | Full explanation, changes only, or minimal feedback (L cycles, or set it in Accessibility); remembered locally. Mistakes are always explained in full. |
| **Learning insights** | A deterministic classifier tags real mistakes (changing one side only, repeating an operation instead of inverting it, dividing or multiplying by zero, growing x terms instead of gathering them). After the same mistake appears three times the game offers a short concept note and a targeted practice trial; the result of that practice trial is reported as it happened. Records shows tallies and, only with enough completed trials, an early-versus-recent comparison, always labelled as a pattern and not as proof of learning. |
| **Chapters** | I Awakening (add/subtract), II Resonance (divide), III Equilibrium (multi-step, negatives, x on both sides), IV Fracture (Detective), V Silence (audio-only). Plus archives: Echoes and Records. Browsing a chapter previews its lighting. |
| **Trials (gameplay HUD)** | Fullscreen 3D with a minimal HUD: chapter/trial/progress top-left, equation top-centre, audio/accessibility/pause top-right, operation controller bottom-centre, subtitles bottom-left, undo/hint/repeat/why/steps bottom-right. The camera flies in from the menu (skippable) and pulls back to the activated gateway on completion. |
| **Balance Lab logic** | 24 challenges across 5 levels plus endless generated practice. Choose add / subtract / multiply / divide, a number or an x term, and both sides / left only / right only. Valid steps keep the 3D beam level; invalid steps are previewed, tip the beam toward the heavier side and are explained, without touching the real equation. Undo, redo, reset, step history, hints, "explain last change", completion summary and "replay solution". |
| **Detective Mode** | 17 worked solutions, each with exactly one broken transition (arithmetic, sign, division, one-side-only, simplification, distribution). The student picks the first broken transition, then repairs it. Nothing reveals the answer before submission — not colour, sound or accessibility labels. "Hear only the difference" describes what changed on each side neutrally. |
| **Echo Mode** | Step through 8 solution timelines and listen three ways: full equation, changes only, or the concept behind the step. Changed terms are highlighted and removed terms struck through. Includes an ear-training quiz: hear two equations, choose the operation. |
| **Blackout Mode** | The screen fades to black. Speech (or the user's screen reader) delivers everything; every action is a key. Optional on-screen transcript for deaf and hard-of-hearing players and demos. Escape or an on-screen button exits at any time. |
| **Progress** | Equations solved, Detective cases, Blackout solves, step accuracy, highest level, perfect transformations, concepts used, six achievements. Only real local activity; nothing is pre-filled. Reset with confirmation. |
| **Accessibility** | High contrast (solid black panels, white text, yellow focus), text size up to 150 %, reduced motion, speech on/off, speed, voice (marked *on device* or *network*), Screen reader mode, single-key shortcuts on/off, captions. |
| **Settings** | Graphics quality (automatic / low / medium / high) and independent volumes for music, ambience, effects and narration; stereo placement. |

## What is new here

1. **Transformations as first-class data.** Every step is stored as structured metadata (`{ type, value, term, side }`), so "changes only" and "concept" narration are generated from what actually happened, not guessed from text.
2. **Equivalence, not pattern matching.** A step is judged by comparing solution sets exactly. One-sided operations are not rejected blindly: doubling only the left side of `2x − 6 = x − 3` is accepted (both sides are 0 at the solution), and the app explains why it is a special case. Multiplying by zero is flagged as "balanced but erases the information".
3. **A balance that means something.** The beam angle comes from evaluating each plate at the known solution. Negative or fractional amounts switch to a clearly labelled *symbolic view* instead of pretending negative weights exist.
4. **Nonvisual completion.** Blackout Mode is a full challenge loop — choose, type, confirm, hear the change, undo, hint — with no mouse at any point.

## Mathematical engine (`src/engine/`)

- `rational.js` — exact fractions (reduced, sign-normalised, overflow-checked). Parses `7`, `-3`, `3/4`, `1 1/2`, `2.5`. No floating point in any decision.
- `equation.js` — an equation is two lists of terms (x terms, constants, and `k(x + m)` groups) that reduce to `ax + b = cx + d`. Recursive-descent parser (no `eval`), LaTeX and plain-text output, solution set (`unique` / `none` / `all`), isolation detection.
- `transformations.js` — applies operations to one or both sides; blocks division by zero and multiplying by x; `evaluateStep()` classifies a proposed step as `valid`, `invalid` or `blocked` with a reason (`ok`, `one-side`, `one-side-special`, `multiply-zero`, `no-change`, …) and the plate values at the known solution.
- `validator.js` — exact equivalence via solution sets; finds broken transitions in a step list.
- `solver.js` — deterministic reference strategy (rewrite → gather x terms → remove the constant → divide or multiply by the reciprocal) used for hints, Echo timelines and the "best" step count.
- `generator.js` — seeded PRNG (mulberry32); builds each equation backwards from a chosen positive integer solution for levels 1–5.
- `narration.js` — numbers and fractions to words ("negative two thirds", "thirteen halves"), equations to speech ("two times the quantity x plus three equals fourteen"), change descriptions, concept explanations, feedback and hints.
- `history.js` — undo / redo / branch.

All content data (`src/data/`) is validated by tests: every challenge has its stated solution, every Detective case has exactly one broken transition at the declared step and every other step follows from its claimed operation, every Echo track stays equivalent and ends with x isolated.

## The 3D world (`src/world/`)

- `World.js` — one WebGL renderer for the whole app: PBR materials, ACES filmic tone mapping, sRGB output, warm directional sun with soft PCF shadows, hemisphere ambient, a frontal fill so artifact faces stay readable, image-based lighting from a PMREM of the procedural sky, exponential fog. Post-processing (medium/high): bloom with a high threshold so only emissive energy glows, a custom grading pass (filmic contrast, warm highlights / cool shadows, vignette, fine grain) and an output pass. A camera director moves between composed shots — menu orbit, gameplay, completion pull-back, codex — with eased, skippable transitions and subtle parallax.
- `environment.js` — the observatory: lathe-turned floating island, polished floor with engraved symbol band, dais, great ring gate (extruded, bevelled) with instanced gold studs, rotating mechanical rings, buttresses with energy strips, instanced colonnades and lintels, floating islands, a distant ring and obelisks, noise-displaced mountains, foreground shards, light-shaft cones, dust. Five lighting presets blend smoothly per chapter.
- `shaders.js` — custom GLSL: sky (gradient, sun disk and glow, stars), cloud sea (fbm with lighting from the density gradient and distance fog), light shafts, floor energy channels (rings, spokes, travelling pulse, instability flicker), dust motes, transient sparks, gateway portal, colour grade.
- `artifact.js` — the Balance: stepped foundation with an engraved, glowing symbol band, orbiting rings, a two-part column around a turquoise energy core in a gyroscopic cage, pivot hub with meshing gears that turn with the beam, dial and needle, tapered beam, suspended ceramic platforms. Variables are translucent energy cubes with an inner crystal and engraved x; numbers are ivory ceramic blocks (1, 5, 10, 50) with gold numerals. New objects gather energy, materialise and drop; removed objects dissolve into particles that stream into the core. Beam: damped torsion spring toward the mathematically correct angle; platforms: pendulums driven by the suspension's real acceleration. Negative or fractional amounts switch to labelled holographic tokens (symbolic view).
- `models.js` — loads eight GLB models from `public/models/` (balance, X cube, weights 1/5/10/50, column, floating island; about 2 MB, PBR materials, no textures). They replace the procedural balance, platform objects, pillars and floating islands once loaded; until then, or if loading fails, the procedural versions stay. The balance model is driven by the same physics (beam, hangers, gears, core nodes); weights carry a high-contrast value badge and cubes a printed x so values stay readable at game distance.
- `textures.js` — all textures (stone, floor, brushed metal, symbol band, numerals, glyphs, tokens) are drawn procedurally on canvases.
- `index.js` — the world is optional: views talk to a proxy that queues calls while it loads and does nothing if WebGL is unavailable, in which case a painted backdrop and a text readout of the balance are shown. The game never depends on the 3D view.
- Performance: instanced meshes, shared materials and geometry, quality presets (pixel ratio, shadows, post-processing, particle counts, cloud octaves, texture size), an automatic pixel-ratio drop if the first seconds run below 40 fps, rendering paused during Blackout Mode, lazy-loaded Three.js chunk.

## Audio architecture (`src/audio/`)

- `audioManager.js` — a single `AudioContext` created on the first user gesture (autoplay policies), master gain → compressor → analyser → output; optional stereo panning.
- `soundscape.js` — a layered procedural soundscape: two panned wind layers (filtered brown noise with slow LFOs), a deep mechanical drone, distant metallic resonances through a generated-impulse reverb, and evolving harmonic pads; completing a trial adds a shimmer layer. Chapters transpose the harmony; Silence removes the music. Music and ambience sit on a bus that is automatically ducked while narration speaks.
- `soundEffects.js` — procedural mallet tones on a pentatonic palette: select, key, place, remove, success, invalid (soft low "thunk", panned toward the heavier side), navigate (pitch follows position), solved, complete. No audio files. Pitch and stereo are always supporting cues; every event is also spoken and written.
- `speechManager.js` — `SpeechSynthesis` with a real queue: interrupting speech cancels and clears the queue (with a short delay to work around Chrome dropping an utterance queued right after `cancel()`), appended speech waits its turn, a watchdog recovers when an engine never fires `end`. Handles late voice loading, rate, voice choice, repeat-last. Only English voices are chosen automatically; if none are installed the Settings page says so.
- **No double narration:** in Screen reader mode (or when speech is off or unsupported) narration goes to ARIA live regions for the user's own screen reader, and EchoStep's voice stays silent. Visible captions are `aria-hidden` so they are never read twice.
- The Blackout waveform reads the analyser for effect audio. Browsers do not expose speech audio to Web Audio, so while speaking the waveform follows word-boundary events — an approximation, not a measurement.

## Accessibility implementation

- Semantic landmarks, one `h1` per view, logical headings, skip link, focus moved to the page heading on navigation and to results panels on completion.
- Everything operable by keyboard; native radio groups, buttons, `<dialog>` (focus trapped, Escape closes, focus returns).
- Visible focus ring with offset on every control; high-contrast mode uses a black/yellow double ring.
- Equations: KaTeX visuals are `aria-hidden`; each equation carries a spoken sentence for assistive technology.
- Status never relies on colour alone: ✓ / ✕ / ? markers, "Broken step" / "Checked: valid" text, underline on changed terms, strike-through on removed terms, text status on the scale.
- Single-key shortcuts: ignored in text fields and with Ctrl/Alt/⌘, scoped to the activity, and can be switched off. In the Lab's numeric value field, letters are never valid input, so they are routed to the shortcuts instead of being typed.
- Reduced motion (OS or in-app), text size up to 150 %, dark mode, high-contrast mode, 44 px minimum targets, no timed challenges.
- Blackout Mode uses `role="application"`, marks the rest of the page `inert`, keeps focus inside, and has a visible exit button.

These follow WCAG 2.2 AA principles. **EchoStep has not been formally audited, and it has not been tested with real screen-reader users**; see Limitations.

## Technology

Vanilla JavaScript (ES modules) · Vite · Three.js (with EffectComposer, UnrealBloomPass, custom GLSL) · KaTeX · Web Audio API · Web Speech API (SpeechSynthesis) · LocalStorage · Vitest · Fontsource (Space Grotesk, DM Sans, IBM Plex Mono, self-hosted) · custom SVG icons. No backend, no accounts, no API keys, no analytics.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 190 unit tests
npm run build      # static build in dist/
npm run preview    # serve the production build
```

Deploy: import the repository in Vercel (framework preset *Vite*). `vercel.json` rewrites all routes to `index.html` for client-side routing and sets long-term caching for hashed assets.

## Keyboard controls

| Where | Keys |
| --- | --- |
| Everywhere | `?` keyboard reference · `Tab` move between controls |
| Title screen / pause | `↑` `↓` choose · `Enter` select · `Escape` close the pause menu |
| Trials | `A` `S` `M` `D` operation · `X` number ↔ x term · `T` both / left / right · `0–9` `−` `/` value · `Enter` apply · `U` undo · `Y` redo · `R` repeat equation · `C` why (explain last change) · `H` hint · `I` hear how to play · `L` switch narration detail · `W` watch the last step again · `Space` skip an animation · `N` next trial · `P` or `Escape` pause · any key skips a camera transition |
| Echo Mode | `←` `→` previous / next step · `1` full equation · `2` changes only · `3` concept |
| Detective Mode | arrow keys within the transition list · `H` hint |
| Blackout Mode | `A` `S` `M` `D` · `X` · digits `−` `/` · `Backspace` · `Enter` · `R` equation · `C` last change · `H` hint · `U` undo · `T` transcript · `Space` instructions · `Esc` exit |

## Testing

- To reproduce the demo, open `/blackout?trial=L3-01` and activate Enter Blackout Mode. On the English keyboard layout press S, 6, Enter, D, 2, Enter. The result should be x = 4. The next round resumes random selection.
- For the visible trial use `/play/L3-01`. For a quick undo check open `/play/L1-01`, press S, 3, Enter, U in quick succession, wait two seconds and confirm the starting equation is still active. Press Y to redo.

- `npm test` runs 190 Vitest tests, including the transformation planner (frames preserve totals, end on the true layout, refuse misleading cases), misconception classification (every reference solution of all 24 trials and all 8 Echo tracks produces no tags), insight storage, and: rational arithmetic and parsing, equation parsing/formatting, solution sets and equivalence, every operation including edge cases (division by zero, multiplying by zero, negative coefficients, fractions, one-sided steps that happen to stay equivalent), the solver, narration wording, the generator (1,000 generated equations checked), validation of all challenge / Detective / Echo data, the 3D plate layout and tilt mapping, and undo/redo.
- Measured in the Chromium preview (pane hidden, so timing is throttled and **frame rate was not measured**): about 300 draw calls and 330,000 triangles per frame on a gameplay screen (scene plus shadow and post-processing passes, averaged over 45 frames), no growth in GPU geometries or textures after repeated navigation between menu and trials, and automatic resolution scaling kicks in when early frames are slow. These are counts, not performance claims for any particular laptop.
- Manually tested in Chromium (desktop app's built-in browser, whose pane was hidden, so frames were throttled and animations were inspected frame by frame rather than at full speed): the title screen and keyboard menu navigation, the camera transition into a trial and skipping it, an invalid one-sided step (preview, tilt, explanation), valid steps to completion (finale, camera pull-back, portal, stats, achievement), the chapter screen with real progress, Detective, Echo and Blackout in the codex frame (including Blackout start, solve, Escape exit and focus return in an earlier build), chapter lighting changes, high contrast, layouts at 1920×1080, 1366×768, 1280×720 and 390×844 (everything fits without scrolling, no horizontal overflow), rapid keyboard input during animations (apply, undo, redo, apply, divide in quick succession), leaving a page mid-animation, a complete Quick experience, a three-mistake sequence that produced the practice offer, a complete keyboard-only Blackout run, the game with the GLB models missing (procedural fallback), and no console errors.
- **Not tested:** other browsers (Firefox, Safari), real screen readers (NVDA, JAWS, VoiceOver), real mobile devices or integrated-GPU laptops (frame rates are not measured), and the *sound* of speech, music and ambience — the test machine had no English voices and audio was not listened to, so narration was verified through subtitles and the transcript.

## Limitations

- Linear equations in one variable only; no inequalities, systems, exponents or nested parentheses.
- Distribution and combining like terms appear in Detective and Echo content but are not available as free-form Lab operations.
- Transformation visualization covers whole, non-negative amounts that fit on the platforms (at most 12 objects each); everything else falls back to the symbolic view with spoken reasoning only.
- Misconception detection is rule-based and conservative: it recognises a handful of patterns, can miss mistakes, and says nothing about why a student made a step. The optional learning assessment from the original plan was not built.
- If no English speech voice is installed, narration is shown as subtitles and sent to screen readers instead of being spoken by a foreign-language voice.
- Physical weights are used only for non-negative whole numbers; everything else uses the symbolic view.
- Speech quality, voices and whether speech is processed on-device depend on the browser and operating system. Some browsers' voices are network services.
- Speech audio cannot be routed through Web Audio, so stereo placement applies to sound effects only.
- No formal WCAG audit or user study has been carried out.

## Future work

- Usability sessions with blind and low-vision students and their teachers.
- Free-form distribution and like-term operations in the Lab; inequalities; two-variable systems.
- Teacher-authored challenge sets and Detective cases.
- Braille-display-friendly output and Nemeth/UEB math notation options.
- Optional pre-rendered audio for browsers without good local voices.

## Third-party libraries

| Library | License |
| --- | --- |
| [Three.js](https://threejs.org) (including `RoomEnvironment`, `RoundedBoxGeometry` addons) | MIT |
| [KaTeX](https://katex.org) | MIT |
| [Vite](https://vitejs.dev) | MIT |
| [Vitest](https://vitest.dev) | MIT |
| [Fontsource](https://fontsource.org): Space Grotesk, DM Sans, IBM Plex Mono | Fonts: SIL Open Font License 1.1; packages: MIT |

Icons, the logo, textures and sound effects are original and generated in code. The GLB models in `public/models/` were generated for this project with ChatGPT (OpenAI); procedural fallbacks for each of them are generated in code.

## AI-assisted development disclosure

Claude (Anthropic) helped implement the game, tests and documentation. ChatGPT (OpenAI) assisted with concept development, browser testing, debugging, readability and the demo workflow, and generated the eight GLB models in `public/models/`.
