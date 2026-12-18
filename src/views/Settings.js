import { getSettings, updateSettings, DEFAULT_SETTINGS } from '../state/settings.js';
import { getVoices, onVoicesChanged, previewVoice, speechSupported, selectedVoice, hasEnglishVoice } from '../audio/speechManager.js';
import { sfx } from '../audio/soundEffects.js';
import { unlockAudio } from '../audio/audioManager.js';
import { shortcutsHtml, openDialog } from '../components/Shell.js';
import { escapeHtml } from '../components/EquationDisplay.js';
import { resetProgress } from '../state/progress.js';
import { narrate } from '../audio/speechManager.js';

function radios(name, options, value) {
  return options.map(([v, label]) => `
    <label class="seg__opt"><input type="radio" name="${name}" value="${v}" ${String(value) === String(v) ? 'checked' : ''}><span class="seg__face">${label}</span></label>`).join('');
}

function toggle(name, label, desc, checked) {
  return `<div class="setting setting--toggle">
    <label class="switch">
      <input type="checkbox" name="${name}" ${checked ? 'checked' : ''} aria-describedby="${name}-desc">
      <span class="switch__track" aria-hidden="true"></span>
      <span class="setting__label">${label}</span>
    </label>
    <p class="setting__desc" id="${name}-desc">${desc}</p>
  </div>`;
}

export function mount(root) {
  const s = getSettings();
  root.innerHTML = `
    <section class="settings page page--narrow" aria-labelledby="set-title">
      <header class="page-head">
        <h1 class="page-title" id="set-title">Accessibility</h1>
        <p class="page-lede">Every trial can be completed with the keyboard and by ear. Changes apply immediately and are saved on this device. Volumes and graphics quality are in <a href="/settings">Settings</a>.</p>
      </header>

      <form class="settings__form" data-form novalidate>
        <section class="settings__group" aria-labelledby="g-display">
          <h2 class="section-title" id="g-display">Display</h2>
          <fieldset class="seg setting"><legend class="setting__label">Contrast</legend>
            <div class="seg__row">${radios('contrast', [['normal', 'Cinematic'], ['high', 'High contrast']], s.contrast)}</div>
            <p class="setting__desc">High contrast places solid black panels with white text and thick focus rings over the scene.</p></fieldset>
          <fieldset class="seg setting"><legend class="setting__label">Text size</legend>
            <div class="seg__row">${radios('textScale', [[1, '100%'], [1.125, '112%'], [1.25, '125%'], [1.5, '150%']], s.textScale)}</div></fieldset>
          <fieldset class="seg setting"><legend class="setting__label">Motion</legend>
            <div class="seg__row">${radios('motion', [['system', 'Match system'], ['reduce', 'Reduced'], ['full', 'Full']], s.motion)}</div>
            <p class="setting__desc">Reduced motion places objects on the scale instantly and removes swinging. All information stays available.</p></fieldset>
        </section>

        <section class="settings__group" aria-labelledby="g-audio">
          <h2 class="section-title" id="g-audio">Speech and sound</h2>
          ${toggle('speech', 'Spoken narration', speechSupported ? 'EchoStep reads equations and changes aloud with your browser’s speech engine.' : 'Speech synthesis is not available in this browser. Narration goes to captions and screen readers instead.', s.speech)}
          <div class="setting">
            <label class="setting__label" for="speechRate">Speech speed <output class="mono" data-out="speechRate">${s.speechRate.toFixed(2)}×</output></label>
            <input class="range" type="range" id="speechRate" name="speechRate" min="0.6" max="1.8" step="0.05" value="${s.speechRate}">
          </div>
          <div class="setting">
            <label class="setting__label" for="voiceURI">Voice</label>
            <div class="setting__row">
              <select class="select" id="voiceURI" name="voiceURI" aria-describedby="voice-desc"></select>
              <button class="btn btn--ghost btn--sm" type="button" data-preview>Preview</button>
            </div>
            <p class="setting__desc" id="voice-desc" data-voice-desc></p>
          </div>
          ${toggle('sfx', 'Sound effects', 'Short procedural tones for selecting, placing, balancing and solving. Information is never carried by sound alone.', s.sfx)}
        </section>

        <section class="settings__group" aria-labelledby="g-interact">
          <h2 class="section-title" id="g-interact">Interaction</h2>
          <fieldset class="seg setting"><legend class="setting__label">Narration detail</legend>
            <div class="seg__row">${radios('narrationMode', [['full', 'Full explanation'], ['changes', 'Changes only'], ['minimal', 'Minimal']], s.narrationMode ?? 'full')}</div>
            <p class="setting__desc">Full explanation says what changed and why. Changes only says what changed. Minimal says only the new equation. Mistakes are always explained in full. Press L during a trial to switch.</p></fieldset>
          ${toggle('screenReaderMode', 'Screen reader mode', 'Turns off EchoStep’s own voice and sends every narration to your screen reader through live regions, so you never hear two voices at once.', s.screenReaderMode)}
          ${toggle('shortcuts', 'Single-key shortcuts', 'Letter keys such as A, S and U act inside activities. They never fire while you type in a field or hold Ctrl, Alt or ⌘. Blackout Mode always uses its keys.', s.shortcuts)}
          ${toggle('captions', 'Visible captions', 'Shows narration as text at the bottom of the screen, and the transcript in Blackout Mode.', s.captions)}
        </section>
      </form>

      <section class="settings__group" aria-labelledby="g-keys">
        <h2 class="section-title" id="g-keys">Keyboard reference</h2>
        <div class="kbd-ref">${shortcutsHtml()}</div>
      </section>

      <section class="settings__group" aria-labelledby="g-data">
        <h2 class="section-title" id="g-data">Data</h2>
        <div class="setting__row">
          <button class="btn btn--ghost" type="button" data-defaults>Restore default settings</button>
          <button class="btn btn--danger" type="button" data-reset>Reset progress…</button>
        </div>
      </section>
    </section>`;

  const form = root.querySelector('[data-form]');
  const voiceSelect = root.querySelector('#voiceURI');
  const voiceDesc = root.querySelector('[data-voice-desc]');

  function fillVoices() {
    const voices = getVoices();
    const current = selectedVoice();
    if (!voices.length) {
      voiceSelect.innerHTML = '<option value="">Default voice</option>';
      voiceSelect.disabled = !speechSupported;
      voiceDesc.textContent = speechSupported ? 'Voices are still loading, or your browser exposes only its default voice.' : 'No speech engine available.';
      return;
    }
    voiceSelect.disabled = false;
    voiceSelect.innerHTML = `<option value="">Automatic (${escapeHtml(current?.name ?? 'browser default, English')})</option>${voices.map((v) =>
      `<option value="${escapeHtml(v.voiceURI)}" ${v.voiceURI === getSettings().voiceURI ? 'selected' : ''}>${escapeHtml(v.name)} · ${escapeHtml(v.lang)}${v.localService ? ' · on device' : ' · network'}</option>`).join('')}`;
    const v = selectedVoice();
    if (!hasEnglishVoice() && !v) {
      voiceDesc.textContent = 'No English voice is installed on this device, so narration may sound wrong. Add an English voice in your operating system’s speech settings, or rely on captions or Screen reader mode.';
      return;
    }
    voiceDesc.textContent = v
      ? (v.localService
        ? `${v.name} runs on this device.`
        : `${v.name} is a natural network voice: your browser sends the narration text (equations and feedback, nothing personal) to its speech service. Choose an “on device” voice to keep speech local. Microsoft Edge offers the most natural free voices.`)
      : '';
  }
  fillVoices();
  const offVoices = onVoicesChanged(fillVoices);
  let cleanup = offVoices;

  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.type === 'range') {
      const v = Number(t.value);
      updateSettings({ [t.name]: v });
      const out = root.querySelector(`[data-out="${t.name}"]`);
      if (out) out.textContent = t.name === 'sfxVolume' ? `${Math.round(v * 100)}%` : `${v.toFixed(2)}×`;
    }
  });
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.type === 'range') {
      if (t.name === 'sfxVolume') { unlockAudio(); sfx.success(); }
      return;
    }
    if (t.type === 'checkbox') {
      updateSettings({ [t.name]: t.checked });
      if (t.name === 'sfx' && t.checked) { unlockAudio(); sfx.soft(); }
      if (t.name === 'speech' && t.checked) narrate('Narration on.', { remember: false });
    } else if (t.type === 'radio') {
      updateSettings({ [t.name]: t.name === 'textScale' ? Number(t.value) : t.value });
    } else if (t.name === 'voiceURI') {
      updateSettings({ voiceURI: t.value });
      fillVoices();
      previewVoice();
    }
  });

  root.querySelector('[data-preview]').addEventListener('click', () => previewVoice());
  root.querySelector('[data-defaults]').addEventListener('click', () => {
    updateSettings({ ...DEFAULT_SETTINGS });
    offVoices();
    cleanup = mount(root);
    narrate('Default settings restored.', { remember: false });
    root.querySelector('#set-title')?.focus();
  });
  root.querySelector('[data-reset]').addEventListener('click', () => {
    openDialog({
      title: 'Reset all progress?',
      body: '<p>This permanently erases your solved equations, closed cases, achievements and statistics on this device. It cannot be undone. Settings are kept.</p>',
      actions: [
        { label: 'Cancel', className: 'btn--ghost' },
        { label: 'Erase progress', className: 'btn--danger', onClick: () => { resetProgress(); narrate('Progress erased.'); } },
      ],
    });
  });

  return () => cleanup();
}
