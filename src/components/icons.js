/**
 * Custom stroke icons, drawn on a 24px grid. All are decorative
 * (aria-hidden); every button that uses one also has a text label.
 */
const paths = {
  add: '<path d="M12 5v14M5 12h14"/>',
  subtract: '<path d="M5 12h14"/>',
  multiply: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  divide: '<path d="M5 12h14"/><circle cx="12" cy="6.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="17.5" r="1.3" fill="currentColor" stroke="none"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
  reset: '<path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  repeat: '<path d="M4 10v-.5A4.5 4.5 0 018.5 5H19"/><path d="M16 2l3 3-3 3"/><path d="M20 14v.5a4.5 4.5 0 01-4.5 4.5H5"/><path d="M8 22l-3-3 3-3"/>',
  explain: '<path d="M4 6h16M4 12h10M4 18h7"/><path d="M17 15l3 3-3 3"/>',
  hint: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0012 3z"/>',
  soundOn: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7"/><path d="M18.5 5.5a9 9 0 010 13"/>',
  soundOff: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5z"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  wave: '<path d="M2 12h3l2-5 3 10 3-14 3 14 2-5h4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>',
  ear: '<path d="M6 9a6 6 0 1112 0c0 3-2 4-3 5.5S14 19 12 20.5 8 20 8 18"/><path d="M10 9a2 2 0 114 0c0 1.5-2 2-2 3.5"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0112 5c5 0 9 4.5 10 7a13 13 0 01-3.2 4.3M6.1 6.2A13 13 0 002 12c1 2.5 5 7 10 7a9.8 9.8 0 004.6-1.1"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
  scale: '<path d="M12 3v18M7 21h10M4 7h16"/><path d="M4 7l-2.5 6a3 3 0 005 0L4 7zM20 7l-2.5 6a3 3 0 005 0L20 7z"/>',
  next: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  access: '<circle cx="12" cy="4.5" r="1.6"/><path d="M5 8.5l7 1.5 7-1.5M12 10v4.5M12 14.5l-3.5 6M12 14.5l3.5 6"/>',
  steps: '<path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/>',
};

export function icon(name, { size = 20, className = '' } = {}) {
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name] ?? ''}</svg>`;
}

/**
 * The EchoStep mark: an equals sign whose upper bar is an audio waveform —
 * the two halves of the product in one glyph.
 */
export function logo({ size = 36 } = {}) {
  return `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <rect x="1" y="1" width="38" height="38" rx="9" fill="var(--logo-bg)"/>
    <path d="M7 15.5h6.2l2.2-5.2 3.1 10.4 3-12.4 3 10.4 2.1-3.2H33" fill="none" stroke="var(--logo-fg)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M7 26h26" fill="none" stroke="var(--logo-fg)" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`;
}
