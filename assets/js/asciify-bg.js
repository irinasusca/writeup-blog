// Asciify background for Hugo PaperMod.
// Shown on every page. On single posts it fades and
// blurs away as you scroll so it never sits behind the text you are reading.
//
// Light mode: Swell. Dark mode: Constellation (see THEME_PRESETS).
import { background, swell, constellation } from 'asciify-engine/kit';

const PRESETS = {
  swell:         { preset: swell },
  constellation: { preset: constellation, cursor: 'lantern' },
};

// Animation per theme
const THEME_PRESETS = {
  light: 'swell',
  dark:  'swell',
};

// Ink per theme: set by --ascii-ink in assets/css/extended/theme.css.
// These are only used if that variable is missing.
const FALLBACK_INK = { light: '#ebd5e1', dark: '#A675F0' };

// How strong the pattern is, 0 to 1. Preset default: 0.6 (swell).
const OPACITY = 0.6;

const layer = document.getElementById('asciify-bg');

if (layer) mount(layer);

function mount(layer) {
  const root = document.documentElement;
  // PaperMod sets html[data-theme="dark"] (older versions: body.dark).
  const isDark = () =>
    root.dataset.theme === 'dark' || document.body.classList.contains('dark');
  const currentInk = () =>
    getComputedStyle(root).getPropertyValue('--ascii-ink').trim() ||
    (isDark() ? FALLBACK_INK.dark : FALLBACK_INK.light);

  const currentChoice = () => PRESETS[isDark() ? THEME_PRESETS.dark : THEME_PRESETS.light];
  // `clear` keeps characters away from the intro text / post title.
  const clearEl = document.querySelector(layer.dataset.clear || '') || undefined;

  let bg = null;
  let themeObserver = null;
  let paused = false;
  let ink = currentInk();

  // ---- Start the renderer (one instance at a time) ----
  const start = () =>
    background(layer, { ...currentChoice(), clear: clearEl, palette: ink, opacity: OPACITY });

  try {
    bg = start();
  } catch (err) {
    console.warn('[asciify] background failed to start:', err);
    return fail();
  }

  // ---- Follow PaperMod's theme toggle ----
  // On a theme switch the old renderer is destroyed and a new one starts
  // with the new ink and animation (same as a refresh, without reloading).
  const syncTheme = () => {
    const dark = isDark();
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';

    const next = currentInk();
    if (!bg || next === ink) return;
    ink = next;
    bg.destroy?.();
    try {
      bg = start();
      if (paused) bg.pause?.();   // keep it stopped if a post has faded it out
    } catch (err) {
      console.warn('[asciify] restart after theme switch failed:', err);
      bg = null;
      fail();
    }
  };
  syncTheme();
  themeObserver = new MutationObserver(syncTheme);
  themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // No WebGL2: the kit returns an inert handle. Drop the layer entirely.
  if (bg && bg.supported === false) {
    bg.destroy?.();
    return fail();
  }


  // ---- Fade + blur away on scroll (single posts only) ----
  // data-fade="true" on posts; every other page keeps the background.
  const fade = layer.dataset.fade === 'true';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const fadeDistance = () => window.innerHeight * 0.6;
  let ticking = false;

  const update = () => {
    ticking = false;
    const p = fade ? Math.min(1, Math.max(0, window.scrollY / fadeDistance())) : 0;

    layer.style.opacity = String(1 - p);
    // Reduced motion: plain fade, no blur.
    layer.style.filter = reduceMotion.matches || p === 0 ? '' : `blur(${(p * 10).toFixed(1)}px)`;

    // Fully gone: hide and stop rendering. Back near the top: resume.
    const gone = p >= 1;
    layer.style.visibility = gone ? 'hidden' : '';
    if (gone && !paused) { bg.pause?.(); paused = true; }
    else if (!gone && paused) { bg.play?.(); paused = false; }
  };

  const onScroll = () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  };

  if (fade) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }
  update();
  // Gentle fade-in on load, then let scroll drive opacity directly.
  setTimeout(() => layer.classList.add('is-live'), 450);

  // ---- Lifecycle ----
  // Back/forward cache keeps the page alive: pause rather than destroy.
  const onPageHide = (e) => {
    if (e.persisted) { bg.pause?.(); paused = true; }
    else destroy();
  };
  const onPageShow = (e) => {
    if (e.persisted) { paused = false; update(); if (!paused) bg.play?.(); }
  };
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  function destroy() {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    themeObserver.disconnect();
    bg.destroy?.();
    bg = null;
  }

  function fail() {
    themeObserver?.disconnect();
    layer.remove();
  }

  // Handy for debugging in the console.
  window.__asciifyBg = { destroy };
}