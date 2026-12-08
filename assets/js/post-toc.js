// Side table of contents: highlights the heading you're reading (scrollspy).
(() => {
  const toc = document.getElementById('post-toc');
  if (!toc) return;
  const box = toc.querySelector('.ptoc-box');
  const links = [...toc.querySelectorAll('a[href^="#"]')];
  if (!links.length) return;

  // Wide screens: always open, floating on the left.
  // Smaller screens: collapsed "contents" box above the post.
  const wide = matchMedia('(min-width: 1540px)');
  const setMode = () => { box.open = wide.matches; };
  setMode();
  wide.addEventListener?.('change', setMode);

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const targets = links
    .map((a) => {
      const id = decodeURIComponent(a.getAttribute('href').slice(1));
      const el = document.getElementById(id);
      return el ? { a, el } : null;
    })
    .filter(Boolean);
  if (!targets.length) return;

  const OFFSET = 120; // a heading counts as "current" once it's this close to the top
  let current = null;
  let ticking = false;
  let settling = false; // true while the page glides to a clicked section
  let settleTimer = 0;

  // scroll the TOC so the given link sits comfortably in view
  const keepVisible = (a, center) => {
    if (box.scrollHeight <= box.clientHeight) return;
    const r = a.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (!center && r.top >= b.top + 28 && r.bottom <= b.bottom - 28) return;
    box.scrollTo({
      top: box.scrollTop + (r.top - b.top) - (box.clientHeight - r.height) / 2,
      behavior: reduceMotion.matches ? 'auto' : 'smooth',
    });
  };

  const setActive = (t, center) => {
    if (t !== current) {
      current?.a.classList.remove('is-active');
      current?.a.removeAttribute('aria-current');
      t.a.classList.add('is-active');
      t.a.setAttribute('aria-current', 'location');
      current = t;
    }
    keepVisible(t.a, center);
  };

  const update = () => {
    ticking = false;
    let active = targets[0];
    for (const t of targets) {
      if (t.el.getBoundingClientRect().top - OFFSET <= 0) active = t;
      else break;
    }
    // at the very bottom, the last heading wins even if it never reaches the top
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      active = targets[targets.length - 1];
    }
    if (active !== current) setActive(active, false);
  };

  const onScroll = () => {
    // while gliding to a clicked section, wait for the page to settle instead of
    // highlighting (and snapping past) every heading flying by
    if (settling) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => { settling = false; update(); }, 140);
      return;
    }
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  for (const t of targets) {
    t.a.addEventListener('click', () => {
      // on small screens, close the box after jumping to a section
      if (!wide.matches) { box.open = false; return; }
      // highlight the clicked item right away and glide the TOC to it once,
      // then ignore scrollspy updates until the page stops moving
      setActive(t, true);
      settling = true;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => { settling = false; update(); }, 600);
    });
  }

  update();
})();
