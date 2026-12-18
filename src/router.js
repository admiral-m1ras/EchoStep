import { focusElement } from './services/accessibility.js';
import { stop as stopSpeech } from './audio/speechManager.js';
import { world } from './world/index.js';
import { setChapterMood } from './audio/soundscape.js';
import { hudControlsHtml, bindHudControls } from './components/Hud.js';

/**
 * History-API router with three layouts over the living world:
 *   menu  — the title screen
 *   game  — the fullscreen gameplay HUD
 *   codex — translucent panels (chapters, Detective, Echo, records, settings)
 */
const ROUTES = [
  { path: /^\/$/, title: 'The Chamber of Balance', layout: 'menu', chapter: 'menu', mode: 'menu', load: () => import('./views/Menu.js') },
  { path: /^\/play(?:\/([\w-]+))?\/?$/, title: 'Trial', layout: 'game', mode: 'gameplay', load: () => import('./views/Game.js'), params: ['id'] },
  { path: /^\/lab(?:\/([\w-]+))?\/?$/, redirect: (p) => `/play${p.id ? `/${p.id}` : ''}`, params: ['id'] },
  { path: /^\/chapters\/?$/, title: 'Chapters', layout: 'codex', kicker: 'The Chamber of Balance', back: ['/', 'Menu'], mode: 'codex', load: () => import('./views/Chapters.js') },
  { path: /^\/detective(?:\/([\w-]+))?\/?$/, title: 'Detective', layout: 'codex', kicker: 'Chapter IV · Fracture', back: ['/chapters', 'Chapters'], chapter: 4, mode: 'codex', load: () => import('./views/Detective.js'), params: ['id'] },
  { path: /^\/blackout\/?$/, title: 'Silence', layout: 'codex', kicker: 'Chapter V · Silence', back: ['/chapters', 'Chapters'], chapter: 5, mode: 'codex', load: () => import('./views/Blackout.js') },
  { path: /^\/echo(?:\/([\w-]+))?\/?$/, title: 'Echoes', layout: 'codex', kicker: 'Archive · Echoes', back: ['/chapters', 'Chapters'], chapter: 3, mode: 'codex', load: () => import('./views/Echo.js'), params: ['id'] },
  { path: /^\/progress\/?$/, title: 'Records', layout: 'codex', kicker: 'Archive · Records', back: ['/chapters', 'Chapters'], mode: 'codex', load: () => import('./views/Progress.js') },
  { path: /^\/accessibility\/?$/, title: 'Accessibility', layout: 'codex', kicker: 'Options', back: ['/', 'Menu'], mode: 'codex', load: () => import('./views/Settings.js') },
  { path: /^\/settings\/?$/, title: 'Settings', layout: 'codex', kicker: 'Options', back: ['/', 'Menu'], mode: 'codex', load: () => import('./views/GameSettings.js') },
];

let outlet;
let cleanup = null;
let unbindCodex = null;
let navToken = 0;
const listeners = new Set();

export function onRouteChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function match(pathname) {
  for (const route of ROUTES) {
    const m = pathname.match(route.path);
    if (m) {
      const params = {};
      (route.params ?? []).forEach((name, i) => { params[name] = m[i + 1]; });
      return { route, params };
    }
  }
  return null;
}

function codexFrame(route) {
  outlet.innerHTML = `
    <div class="codex">
      <header class="hud-top codex__top">
        <a class="hud-back" href="${route.back[0]}"><span aria-hidden="true">←</span> ${route.back[1]}</a>
        <p class="hud-kicker codex__kicker">${route.kicker}</p>
        ${hudControlsHtml()}
      </header>
      <div class="codex__scroll"><div class="codex__body" data-view></div></div>
    </div>`;
  unbindCodex = bindHudControls(outlet);
  return outlet.querySelector('[data-view]');
}

async function render({ focus = true } = {}) {
  const token = ++navToken;
  const { pathname, search } = window.location;
  const found = match(pathname);
  if (found?.route.redirect) {
    history.replaceState({}, '', found.route.redirect(found.params));
    return render({ focus });
  }
  unbindCodex?.();
  unbindCodex = null;
  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null;
  }
  stopSpeech();
  listeners.forEach((fn) => fn(pathname));

  if (!found) {
    document.body.dataset.layout = 'codex';
    const view = codexFrame({ back: ['/', 'Menu'], kicker: 'Lost' });
    view.innerHTML = `<section class="page page--narrow notfound"><h1 class="page-title">This passage leads nowhere.</h1>
      <p><a class="btn btn--primary" href="/">Return to the menu</a></p></section>`;
    document.title = 'Not found · EchoStep';
    if (focus) focusElement(view.querySelector('h1'));
    return;
  }

  const { route, params } = found;
  document.title = `${route.title} · EchoStep`;
  document.body.dataset.layout = route.layout;
  world.setMode(route.mode);
  if (route.chapter != null) {
    world.setChapter(route.chapter);
    setChapterMood(route.chapter);
  }
  outlet.setAttribute('aria-busy', 'true');
  const mod = await route.load();
  if (token !== navToken) return;
  outlet.removeAttribute('aria-busy');
  outlet.innerHTML = '';
  const root = route.layout === 'codex' ? codexFrame(route) : outlet;
  cleanup = mod.mount(root, { params, query: new URLSearchParams(search), navigate }) ?? null;
  if (focus) focusElement(outlet.querySelector('h1'), { preventScroll: true });
}

export function navigate(to, { replace = false } = {}) {
  const url = new URL(to, window.location.origin);
  if (url.pathname === window.location.pathname && url.search === window.location.search) return;
  if (replace) history.replaceState({}, '', url);
  else history.pushState({}, '', url);
  render();
}

/** Update the URL without re-rendering (e.g. switching trial in place). */
export function setUrl(to) {
  history.replaceState({}, '', new URL(to, window.location.origin));
  listeners.forEach((fn) => fn(window.location.pathname));
}

export function startRouter(el) {
  outlet = el;
  document.addEventListener('click', (event) => {
    const a = event.target.closest('a[href]');
    if (!a || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (a.target && a.target !== '_self') return;
    if (a.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin || a.hasAttribute('download')) return;
    if (url.hash && url.pathname === window.location.pathname) return;
    event.preventDefault();
    navigate(url.pathname + url.search);
  });
  window.addEventListener('popstate', () => render());
  render({ focus: false });
}
