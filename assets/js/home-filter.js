// Home page filter: category (section) + platform · challenge type · topics.
// The normal "latest posts" list stays until you click something; then the
// list is replaced by the filtered results (all pages, not just page 1).
(() => {
  const panel = document.getElementById('home-filter');
  const dataEl = document.getElementById('hf-data');
  const defaultList = document.getElementById('hf-default');
  const results = document.getElementById('hf-results');
  const headingEl = document.getElementById('hf-heading');
  if (!panel || !dataEl || !defaultList || !results) return;
  const defaultHeading = headingEl ? headingEl.dataset.default || '' : '';

  let D;
  try { D = JSON.parse(dataEl.textContent); } catch { return; }

  const items = D.items || [];
  const platforms = D.platforms || [];
  const categories = D.categories || [];
  const labels = D.labels || {};
  const sectionLabel = { posts: 'writeups', writeups: 'writeups', research: 'research' };
  const label = (k) => labels[k] || sectionLabel[k] || k;
  const reserved = new Set([...platforms, ...categories]);

  // On /writeups/ or /research/ the section is fixed; on home it's a choice.
  const fixed = D.sections.length === 1;

  // Nothing preselected: the list shows "Recent" until you click something.
  const defaults = () => ({
    section: fixed ? D.sections[0] : null,
    platform: null,
    cat: null,
    subs: [],        // column 3: several topics, a post must have all of them
  });

  const isEmpty = (s) =>
    (fixed || !s.section) && !s.platform && !s.cat && !s.subs.length;

  // ---- state (also mirrored in the URL so filters can be shared) ----
  let st = defaults();
  let active = false;
  let shown = 20;

  const q = new URLSearchParams(location.search);
  if (q.has('s') || q.has('p') || q.has('c') || q.has('t')) {
    if (!fixed && D.sections.includes(q.get('s'))) st.section = q.get('s');
    st.platform = q.get('p') || null;
    st.cat = q.get('c') || null;
    st.subs = (q.get('t') || '').split(',').filter(Boolean);
    active = !isEmpty(st);
  }

  const matches = (it, s) =>
    (!s.section || it.s === s.section) &&
    (!s.platform || it.g.includes(s.platform)) &&
    (!s.cat || it.g.includes(s.cat)) &&
    s.subs.every((t) => it.g.includes(t));

  const count = (s) => items.reduce((n, it) => n + (matches(it, s) ? 1 : 0), 0);

  // ---- pills ----
  const pill = (text, { selected, onClick, title }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hf-pill';
    b.textContent = text;
    if (title) b.title = title;
    b.setAttribute('aria-pressed', selected ? 'true' : 'false');
    b.addEventListener('click', onClick);
    return b;
  };

  // If a choice has no results with the current selection, drop the other
  // selections (topics first, then platform, then type) until something matches.
  const relax = (s, keep) => {
    for (const f of ['subs', 'platform', 'cat', ...(fixed ? [] : ['section'])]) {
      if (count(s)) break;
      if (f === keep) continue;
      if (f === 'subs' && s.subs.length) s = { ...s, subs: [] };
      else if (f !== 'subs' && s[f]) s = { ...s, [f]: null };
    }
    return s;
  };

  const fill = (el, keys, key, apply) => {
    el.replaceChildren(
      ...keys.map((k) => {
        const next = apply(k);
        return pill(label(k), {
          selected: st[key] === k,
          title: k,
          onClick: () => { st = st[key] === k ? apply(null) : relax(next, key); go(); },
        });
      })
    );
    el.hidden = keys.length === 0;
  };

  const $ = (id) => document.getElementById(id);

  function render() {
    // category: writeups / research (only on home)
    $('hf-sections')?.replaceChildren(
      ...D.sections
        .filter((s) => items.some((it) => it.s === s))
        .map((s) =>
          pill(label(s), {
            selected: st.section === s,
            onClick: () => {
              // click again to deselect; otherwise keep other picks if they still match
              st = st.section === s ? { ...st, section: null } : relax({ ...st, section: s }, 'section');
              go();
            },
          })
        )
    );

    const inSection = st.section ? items.filter((it) => it.s === st.section) : items;
    const has = (t) => inSection.some((it) => it.g.includes(t));

    // column 1: platforms · column 2: challenge types
    fill($('hf-platforms'), platforms.filter(has), 'platform',
      (k) => ({ ...st, platform: k }));
    fill($('hf-categories'), categories.filter(has), 'cat',
      (k) => ({ ...st, cat: k, subs: [] }));

    // column 3: topics that appear together with the selected type
    let subs = [];
    if (st.cat) {
      const freq = new Map();
      for (const it of inSection) {
        if (!it.g.includes(st.cat)) continue;
        for (const t of it.g) if (!reserved.has(t)) freq.set(t, (freq.get(t) || 0) + 1);
      }
      subs = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
    }
    // multi-select: click toggles a topic on/off
    const subEl = $('hf-subtags');
    subEl.replaceChildren(
      ...subs.map((k) => {
        const on = st.subs.includes(k);
        return pill(label(k), {
          selected: on,
          title: k,
          onClick: () => {
            if (on) {
              st = { ...st, subs: st.subs.filter((t) => t !== k) };
            } else {
              let next = { ...st, subs: [...st.subs, k] };
              // nothing has all of these: start over from just this topic
              if (!count(next)) next = relax({ ...st, subs: [k] }, 'subs');
              st = next;
            }
            go();
          },
        });
      })
    );
    subEl.hidden = subs.length === 0;

    // hide the whole tags block if this section has no tags at all
    $('hf-tags-block').hidden =
      $('hf-platforms').hidden && $('hf-categories').hidden && $('hf-subtags').hidden;

    renderResults();
  }

  // ---- results ----
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderResults() {
    // On an old /page/2/ link with no filter, keep Hugo's own page as it is.
    if (!active && /\/page\/\d+\/?$/.test(location.pathname)) {
      results.hidden = true;
      defaultList.hidden = false;
      if (headingEl) headingEl.textContent = defaultHeading;
      return;
    }

    // Same list style with or without a filter: cards + "show more",
    // instead of Hugo's page 1 / page 2 links.
    const list = items.filter((it) => matches(it, st));
    defaultList.hidden = true;
    results.hidden = false;

    if (!active) {
      if (headingEl) headingEl.textContent = defaultHeading;
    } else if (headingEl) {
      // heading: what's selected, e.g. "pwn · bof + canary"
      const picked = [fixed ? null : st.section, st.platform, st.cat].filter(Boolean).map(label);
      if (st.subs.length) picked.push(st.subs.map(label).join(' + '));
      headingEl.innerHTML = `${esc(picked.length ? picked.join(' · ') : label(st.section))}
        <button type="button" class="hf-clear">clear</button>`;
      // on writeups/research the section name is the page title already
      headingEl.querySelector('.hf-clear').addEventListener('click', reset);
    }

    const cards = list.slice(0, shown).map((it) => `
      <article class="post-entry">
        <header class="entry-header"><h2 class="entry-hint-parent">${esc(it.t)}</h2></header>
        ${it.x ? `<div class="entry-content"><p>${esc(it.x)}</p></div>` : ''}
        <footer class="entry-footer"><span>${esc(it.d)}</span>${
          D.readingTime ? `&nbsp;·&nbsp;${it.r} min` : ''}</footer>
        <a class="entry-link" aria-label="post link to ${esc(it.t)}" href="${esc(it.u)}"></a>
      </article>`).join('');

    results.innerHTML = (list.length
      ? cards + (list.length > shown
          ? `<button type="button" class="hf-more">show more (${list.length - shown})</button>` : '')
      : `<p class="hf-empty">Nothing here yet.</p>`);

    results.querySelector('.hf-more')?.addEventListener('click', () => {
      shown += 20;
      renderResults();
    });
  }

  // ---- actions ----
  function syncUrl() {
    const u = new URL(location.href);
    ['s', 'p', 'c', 't'].forEach((k) => u.searchParams.delete(k));
    if (active) {
      if (st.section && !fixed) u.searchParams.set('s', st.section);
      if (st.platform) u.searchParams.set('p', st.platform);
      if (st.cat) u.searchParams.set('c', st.cat);
      if (st.subs.length) u.searchParams.set('t', st.subs.join(','));
    }
    history.replaceState(null, '', u);
  }

  function go() {
    if (isEmpty(st)) return reset();
    active = true;
    shown = 20;
    syncUrl();
    render();
  }

  function reset() {
    st = defaults();
    active = false;
    shown = 20;
    syncUrl();
    render();
  }

  // remember which sections are collapsed (per browser; fine if unavailable)
  for (const sec of panel.querySelectorAll('details.hf-sec')) {
    const key = 'hf-open-' + sec.id;
    try { const v = localStorage.getItem(key); if (v !== null) sec.open = v === '1'; } catch {}
    sec.addEventListener('toggle', () => {
      try { localStorage.setItem(key, sec.open ? '1' : '0'); } catch {}
    });
  }

  panel.hidden = false;
  render();
})();