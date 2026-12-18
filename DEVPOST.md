# EchoStep — The Chamber of Balance

*Algebra you can hear: an accessible 3D puzzle game where the change between two steps is the thing you listen to.*

**Demo video:** https://youtu.be/hvNIw17WeVc
**Play:** https://echostep-49ln.vercel.app · **Code:** https://github.com/admiral-m1ras/EchoStep

## Inspiration

Algebra is mostly comparison: what did this step change, and is the new equation still true? On paper you see both lines at once. A student who works by listening usually hears the whole equation read again after every step and has to hold the previous version in memory to find the difference. The hardest part of the topic gets harder because of the interface.

Existing tools mostly read an equation aloud. We wanted the *transformation* to be audible: not "two x equals eight" again, but "six was subtracted from both sides, and the equation remains balanced."

## What it does

EchoStep is a browser game set in a floating observatory above the clouds. You restore equilibrium to an ancient-future balance by solving linear equations. Every step runs through an exact math engine, is narrated as a change, and is shown physically.

- **Transformation visualization.** The game shows the *reasoning*, not only the result. Subtract 6 from `2x + 6 = 14`: the quantities involved glow, 14 regroups into 6 and 8 on the platform, both groups of 6 dissolve together, the equation becomes `2x = 8`, and the same reasoning is spoken. Divide by 2 and the cubes and the 8 split into equal groups, one matching group staying on each side. When an animation could mislead (negatives, fractions, uneven division) it is not shown; the symbolic view and spoken reasoning are used instead.
- **Mistakes are physical and explained.** Subtract from one side only and the beam tips toward the heavier side, the equation is previewed but never applied, and the game says how to fix it.
- **Play without looking.** Blackout Mode fades the screen to black; the whole challenge runs on speech and single keys with an optional transcript. Every trial can also be played by keyboard alone.
- **Detective Mode** (17 cases, one broken step each), **Echo Mode** (hear a solution as full equation, changes only, or the concept; ear-training quiz) and five chapters that relight the same chamber from dawn to night.
- **Quick experience.** A 60–90 second guided walk-through on the real engine: it reacts to what the player actually does.
- **Narration your way.** Full explanation, changes only, or minimal; a Screen reader mode that sends narration to the user's own screen reader so two voices never overlap; high contrast, reduced motion, text size up to 150 %, adjustable speed and voice.
- **Honest personalisation.** A deterministic tracker tags real mistakes (changing one side, repeating an operation instead of inverting it, multiplying or dividing by zero, growing x terms). After the same mistake appears three times it offers a short concept note and a practice trial, and reports the result as it happened.

## How we built it

- **Math engine, vanilla JavaScript.** Exact rational arithmetic; equations parsed without `eval` into terms that reduce to `ax + b = cx + d`. A step is valid when the solution set is unchanged, so even unusual one-sided steps are judged by effect, not shape. Each step is stored as structured data (`{ type, value, term, side }`), and all narration, hints, concept notes and animations are generated from it.
- **Physical visualization.** A planner turns a step into frames (highlight, regroup, dissolve) and refuses cases it cannot show honestly. The beam angle is computed from the known solution, then driven by a damped spring with pendulum platforms.
- **Three.js world.** Procedural environment, sky and cloud shaders (custom GLSL), light shafts, bloom and a colour grade; eight GLB models (balance, x cube, four weights, column, floating island) with procedural fallbacks; instanced columns and islands; procedural roughness and tint variation on every model material. Quality presets and automatic resolution scaling; if WebGL or the models fail, the game still works.
- **Procedural audio.** Wind, drone, distant resonances and pads through the Web Audio API, ducked automatically under narration; distinct sounds for x cubes, weights of different values, cancelling, multiplying and dividing; stereo placement as a supporting cue only.
- **Tests.** 190 Vitest tests check the engine and all authored content (24 trials, 17 Detective cases, 8 Echo tracks), the transformation planner and the misconception classifier.

## Challenges we ran into

- **What "invalid" means.** Rejecting every one-sided step is simple and wrong. Comparing solution sets handles the genuine edge cases, and multiplying by zero (balanced but meaningless) needed its own explanation.
- **Honest animation.** Negative weights do not exist and 3/2 of a cube is not a thing you can place. Deciding when *not* to animate was as important as animating.
- **Speech that behaves.** Browsers drop utterances queued right after `cancel()`, sometimes never fire `end`, load voices late, and may have no English voice at all. Narration falls back to subtitles and live regions rather than being read by a foreign-language voice.
- **Readability in 3D.** Chains passed in front of numbers, glass cubes hid their own symbol, and badges had to stay legible at game distance; we fixed these by looking at close-ups of the rendered scene.
- **Not leaking answers.** In Detective Mode the "hear the difference" feature describes changes neutrally, and labels stay identical until the student commits.

## Accomplishments that we're proud of

- A complete equation can be solved with the screen dark, from the first instruction to the result.
- The game shows why a step preserves equality, and refuses to show it when the picture would lie.
- Every visual event has a spoken or written equivalent, and the game degrades to text without WebGL, without models, and without a speech voice.

## What we learned

- Describing the *difference* between two steps is more useful than reading each step.
- Accessibility decisions are design decisions: focus order, what is announced and when to stay quiet shaped the product as much as the visuals.
- Storing structured operation data instead of strings made narration, hints, validation and animation share one source of truth.

## Limitations (honest)

- No user study and no formal accessibility audit have been done; we have not tested with blind or low-vision students, or with real screen readers (NVDA, JAWS, VoiceOver).
- Performance was measured only as scene counts (about 300 draw calls and 330,000 triangles per frame on a gameplay screen); frame rates on school laptops and phones were not measured.
- Linear equations in one variable only. Misconception detection is rule-based and can miss mistakes; its results are patterns from a few attempts, not evidence of learning. A planned before/after assessment was not built.
- Speech depends on the browser's voices; natural voices are often network services.

## What's next for EchoStep

- Sessions with blind and low-vision students and their teachers, to test and correct everything above.
- Free-form distribution and like-term operations, inequalities, systems.
- Teacher-authored trials and Detective cases; Braille-display-friendly output.
- A simple, clearly labelled before/after assessment once there is real usage to compare.

## AI assistance and third-party tools

Claude (Anthropic) wrote most of the code, tests and documentation. ChatGPT (OpenAI) contributed to concept development, browser testing, debugging and demo preparation, and generated the eight GLB 3D models in `public/models/`. The algebra, narration, visualization and misconception rules run in the browser with no AI model and no network calls. Libraries: Three.js, KaTeX, Vite, Vitest (MIT) and Fontsource fonts (OFL).

## Built with

JavaScript · Vite · Three.js · GLSL · glTF (GLB) · KaTeX · Web Audio API · Web Speech API · LocalStorage · Vitest · HTML · CSS · Vercel
