import { CHALLENGES } from './challenges.js';

/**
 * The five chapters of the Chamber of Balance. Chapters I–III are balance
 * trials built from the existing challenges; IV is Detective Mode and V is
 * the audio-only Blackout challenge. Each chapter also names the lighting
 * preset of the shared environment (see world/environment.js).
 */
export const CHAPTERS = [
  { n: 1, numeral: 'I', name: 'Awakening', topic: 'Addition and subtraction', kind: 'balance', levels: [1],
    blurb: 'The chamber stirs at dawn. Remove what stands beside x.' },
  { n: 2, numeral: 'II', name: 'Resonance', topic: 'Multiplication and division', kind: 'balance', levels: [2],
    blurb: 'Under a clear sky, x appears many times. Divide it back to one.' },
  { n: 3, numeral: 'III', name: 'Equilibrium', topic: 'Multi-step linear equations', kind: 'balance', levels: [3, 4, 5],
    blurb: 'Golden light, longer paths: two steps, negatives, x on both sides.' },
  { n: 4, numeral: 'IV', name: 'Fracture', topic: 'Find and repair mathematical mistakes', kind: 'detective', href: '/detective',
    blurb: 'A storm moves in. Each record hides one broken step.' },
  { n: 5, numeral: 'V', name: 'Silence', topic: 'Audio-only challenges', kind: 'blackout', href: '/blackout',
    blurb: 'Night falls. Solve by ear, with the keyboard alone.' },
];

export function chapterForLevel(level) {
  return CHAPTERS.find((c) => c.levels?.includes(level)) ?? CHAPTERS[2];
}

export function trialsForChapter(chapter) {
  return CHALLENGES.filter((c) => chapter.levels?.includes(c.level));
}

/** Position of a challenge inside its chapter: { chapter, index, total }. */
export function locate(challenge) {
  const chapter = chapterForLevel(challenge.level);
  const trials = trialsForChapter(chapter);
  const index = trials.findIndex((t) => t.id === challenge.id);
  return { chapter, index, total: trials.length };
}

/** The trial after this one, crossing into the next chapter when needed. */
export function nextTrial(challenge) {
  const i = CHALLENGES.findIndex((c) => c.id === challenge.id);
  return i >= 0 && i < CHALLENGES.length - 1 ? CHALLENGES[i + 1] : null;
}
