import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import 'katex/dist/katex.min.css';

import './styles/variables.css';
import './styles/global.css';
import './styles/components.css';
import './styles/views.css';
import './styles/game.css';
import './styles/animations.css';
import './styles/responsive.css';

import { initAccessibility, isTypingTarget } from './services/accessibility.js';
import { initAudio } from './audio/audioManager.js';
import { initSpeech } from './audio/speechManager.js';
import { initSoundscape } from './audio/soundscape.js';
import { sfx } from './audio/soundEffects.js';
import { mountShell, openShortcuts } from './components/Shell.js';
import { startRouter } from './router.js';
import { initWorld } from './world/index.js';

initAccessibility();
initAudio();
initSpeech();
initSoundscape();
mountShell();

document.addEventListener('keydown', (e) => {
  if (e.key === '?' && !isTypingTarget(e.target) && !document.querySelector('dialog[open]') && !document.body.classList.contains('is-blackout')) {
    e.preventDefault();
    openShortcuts();
  }
});

startRouter(document.getElementById('main'));

// Objects landing on a platform make a sound on that side.
const lastLand = { left: 0, right: 0 };
initWorld(document.getElementById('world'), {
  onLand: (side, item) => {
    const now = performance.now();
    if (now - lastLand[side] > 90) {
      lastLand[side] = now;
      sfx.place(side, item?.type);
    }
  },
});
