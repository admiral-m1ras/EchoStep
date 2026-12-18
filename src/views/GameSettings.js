import { getSettings, updateSettings } from '../state/settings.js';
import { unlockAudio } from '../audio/audioManager.js';
import { sfx } from '../audio/soundEffects.js';
import { previewVoice } from '../audio/speechManager.js';

/**
 * Game settings: graphics quality and the four independent volume
 * channels (music, ambience, effects, narration).
 */
function slider(name, label, value, hint = '') {
  return `<div class="setting">
    <label class="setting__label" for="${name}">${label} <output class="mono" data-out="${name}">${Math.round(value * 100)}%</output></label>
    <input class="range" type="range" id="${name}" name="${name}" min="0" max="1" step="0.05" value="${value}" ${hint ? `aria-describedby="${name}-d"` : ''}>
    ${hint ? `<p class="setting__desc" id="${name}-d">${hint}</p>` : ''}
  </div>`;
}

export function mount(root) {
  const s = getSettings();
  root.innerHTML = `
    <section class="settings page page--narrow" aria-labelledby="gs-title">
      <h1 class="page-title" id="gs-title">Settings</h1>
      <form class="settings__form" data-form novalidate>
        <section class="settings__group" aria-labelledby="gs-gfx">
          <h2 class="section-title" id="gs-gfx">Graphics</h2>
          <fieldset class="seg setting"><legend class="setting__label">Quality</legend>
            <div class="seg__row">
              ${[['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']].map(([v, l]) => `<label class="seg__opt"><input type="radio" name="quality" value="${v}" ${s.quality === v ? 'checked' : ''}><span class="seg__face">${l}</span></label>`).join('')}
            </div>
            <p class="setting__desc">Low turns off post-processing and shadows for integrated graphics; High adds sharper shadows, more particles and full resolution. Automatic also lowers the resolution if the first seconds run slowly. Changes apply when the page reloads.</p>
            <button class="btn btn--ghost btn--sm" type="button" data-reload>Reload now</button>
          </fieldset>
        </section>
        <section class="settings__group" aria-labelledby="gs-audio">
          <h2 class="section-title" id="gs-audio">Audio</h2>
          ${slider('musicVolume', 'Music', s.musicVolume, 'Harmonic pads. A new layer joins when you restore equilibrium.')}
          ${slider('ambienceVolume', 'Ambience', s.ambienceVolume, 'Wind, distant mechanisms and resonance.')}
          ${slider('sfxVolume', 'Sound effects', s.sfxVolume)}
          ${slider('narrationVolume', 'Narration', s.narrationVolume ?? 1, 'Music and ambience automatically lower while narration speaks.')}
          <div class="setting setting--toggle">
            <label class="switch"><input type="checkbox" name="music" ${s.music ? 'checked' : ''}><span class="switch__track" aria-hidden="true"></span><span class="setting__label">Music</span></label>
          </div>
          <div class="setting setting--toggle">
            <label class="switch"><input type="checkbox" name="spatial" ${s.spatial ? 'checked' : ''} aria-describedby="spatial-d"><span class="switch__track" aria-hidden="true"></span><span class="setting__label">Stereo placement</span></label>
            <p class="setting__desc" id="spatial-d">Left-platform sounds lean left, right-platform sounds lean right. A supporting cue only; every event is also spoken and written.</p>
          </div>
          <button class="btn btn--ghost btn--sm" type="button" data-test>Test narration</button>
        </section>
      </form>
    </section>`;

  const form = root.querySelector('[data-form]');
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.type !== 'range') return;
    updateSettings({ [t.name]: Number(t.value) });
    root.querySelector(`[data-out="${t.name}"]`).textContent = `${Math.round(Number(t.value) * 100)}%`;
  });
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.type === 'range') { unlockAudio(); if (t.name === 'sfxVolume') sfx.success(); return; }
    if (t.type === 'checkbox') updateSettings({ [t.name]: t.checked });
    if (t.type === 'radio') updateSettings({ [t.name]: t.value });
  });
  root.querySelector('[data-reload]').addEventListener('click', () => window.location.reload());
  root.querySelector('[data-test]').addEventListener('click', () => previewVoice());
  return () => {};
}
