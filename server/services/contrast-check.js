// The Builder playtest's button contrast check (docs/decisions.md "Readable buttons and timer dropdowns in every Builder
// game"). On the start screen, before the game is started, every visible button and dropdown with words on it is read as
// it is, then hovered (the real mouse), then focused (the keyboard's focus ring): a state whose text is under WCAG's
// contrast against the background behind it (4.5:1, or 3:1 for large text: 24 px, or 18.66 px bold) is a finding, for
// example "the button "Timer: 30 s" is hard to read when hovered: its text is 1.1:1 against its background (needs
// 4.5:1)". It is cheap (at most 12 controls, transitions switched off while it reads) and quiet: no images or emoji-only
// buttons, nothing hidden, zero-size, disabled or off screen, nothing on a picture or gradient it cannot measure, and
// never the kits' own parts (Oomba Canvas .oc, the Oomba Kit's ok-*), which a game cannot change.
// The in-frame functions run with frame.evaluate, so each stays self-contained (no imports, no outer names).

/** In the frame: switch transitions off, mark the controls to read (data-ap-contrast) -> [{ i, x, y, w, h }]. */
export function contrastPrep(opts) {
  const max = (opts && opts.max) || 12;
  if (!document.getElementById('ap-contrast-style')) {
    const st = document.createElement('style'); st.id = 'ap-contrast-style';
    st.textContent = '*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important}';
    (document.head || document.documentElement).appendChild(st);
  }
  const out = [];
  const els = document.querySelectorAll('button,[role=button],select,input[type=button],input[type=submit],a.btn,a.button');
  for (const el of els) {
    if (out.length >= max) break;
    if (el.disabled || el.closest('.oc,[class^="ok-"],[class*=" ok-"],[data-ap-skip]')) continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (r.width < 4 || r.height < 4 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.2) continue;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
    if (el.closest('[hidden],[aria-hidden="true"]')) continue;
    const words = el.tagName === 'SELECT' ? ((el.options[el.selectedIndex] || {}).text || '') : el.tagName === 'INPUT' ? el.value : (el.innerText || '');
    if (!/[\p{L}\p{N}]/u.test(words)) continue;   // a picture, an icon or an emoji: its colours are not the text colour
    el.setAttribute('data-ap-contrast', String(out.length));
    out.push({ i: out.length, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height });
  }
  return out;
}

/** In the frame: the contrast of marked control i in its present state. o: { i, state ('normal'|'hover'|'focus') }
 *  -> { label, ratio, need, state, bad } or null (gone, or a background it cannot measure). */
export function contrastOf(o) {
  const el = document.querySelector(`[data-ap-contrast="${o.i}"]`); if (!el) return null;
  if (o.state === 'focus') { try { el.focus({ preventScroll: true, focusVisible: true }); } catch (e) { el.focus(); } }
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
  const rgba = c => {
    if (!c || c === 'transparent') return [0, 0, 0, 0];
    const m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(c);
    if (m) { const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]; return [+m[1], +m[2], +m[3], a]; }
    g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1);   // color(srgb ...), oklab(...), color-mix
    const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, under) => { const a = top[3] + under[3] * (1 - top[3]); if (!a) return [0, 0, 0, 0]; return [0, 1, 2].map(k => (top[k] * top[3] + under[k] * under[3] * (1 - top[3])) / a).concat(a); };
  const cs = getComputedStyle(el), op = Math.max(0, Math.min(1, +cs.opacity || 1));
  // The background: this control's own fill, then each parent's, until one is solid (a picture or gradient on the way,
  // other than the page's own: not measurable, so no finding).
  const layers = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const s = getComputedStyle(n), root = n === document.body || n === document.documentElement;
    if (!root && s.backgroundImage && s.backgroundImage !== 'none') return null;
    const c = rgba(s.backgroundColor);
    if (n === el) c[3] *= op;
    if (c[3] > 0) layers.push(c);
    if (c[3] >= 1) break;
  }
  let bg = [255, 255, 255, 1];
  for (let k = layers.length - 1; k >= 0; k--) bg = over(layers[k], bg);
  const fgc = rgba(cs.color); fgc[3] *= op;
  const fg = over(fgc, bg);
  const lum = c => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  const px = parseFloat(cs.fontSize) || 16, bold = (parseInt(cs.fontWeight, 10) || 400) >= 700;
  const need = px >= 24 || (bold && px >= 18.66) ? 3 : 4.5;
  const words = el.tagName === 'SELECT' ? ((el.options[el.selectedIndex] || {}).text || '') : el.tagName === 'INPUT' ? el.value : (el.innerText || '');
  const label = words.replace(/\s+/g, ' ').trim().slice(0, 40);
  return { label, kind: el.tagName === 'SELECT' ? 'dropdown' : 'button', state: o.state, ratio: Math.round(ratio * 10) / 10, need, bad: ratio < need - 0.05 };
}

/** In the frame: put everything back (the transitions, the marks, the focus). */
export function contrastDone() {
  const st = document.getElementById('ap-contrast-style'); if (st) st.remove();
  for (const el of document.querySelectorAll('[data-ap-contrast]')) el.removeAttribute('data-ap-contrast');
  if (document.activeElement && document.activeElement !== document.body) try { document.activeElement.blur(); } catch (e) { /* fine */ }
}

/** The findings, one line per control: 'the button "Timer: 30 s" is hard to read when hovered and when focused: its text
 *  is 1.1:1 against its background (needs 4.5:1)'. results: contrastOf() results. */
export function contrastFindings(results) {
  const by = new Map();
  for (const r of results || []) {
    if (!r || !r.bad) continue;
    const k = `${r.kind}|${r.label}`;
    if (!by.has(k)) by.set(k, { ...r, states: [] });
    const x = by.get(k); x.states.push(r.state); if (r.ratio < x.ratio) { x.ratio = r.ratio; x.need = r.need; }
  }
  const when = { normal: 'as it is', hover: 'when hovered', focus: 'when focused' };
  return [...by.values()].slice(0, 6).map(x => `the ${x.kind} "${x.label}" is hard to read ${x.states.map(s => when[s] || s).join(' and ')}: its text is ${x.ratio}:1 against its background (needs ${x.need}:1)`);
}

/** In Node: read every control on the screen as it is, hovered and focused. page: the Playwright page; frame: the game
 *  frame. -> findings (strings). About 0.1 to 0.6 s. */
export async function checkContrast(page, frame, { max = 12 } = {}) {
  const list = await frame.evaluate(contrastPrep, { max }).catch(() => []);
  const results = [];
  try {
    if (!list.length) return [];
    let dx = 0, dy = 0;
    try { const fe = await frame.frameElement(); const box = fe ? await fe.boundingBox() : null; if (box) { dx = box.x; dy = box.y; } } catch { /* the main frame */ }
    for (const c of list) {
      results.push(await frame.evaluate(contrastOf, { i: c.i, state: 'normal' }).catch(() => null));
      await page.mouse.move(dx + c.x, dy + c.y).catch(() => {});
      results.push(await frame.evaluate(contrastOf, { i: c.i, state: 'hover' }).catch(() => null));
      await page.mouse.move(0, 0).catch(() => {});
      results.push(await frame.evaluate(contrastOf, { i: c.i, state: 'focus' }).catch(() => null));
    }
  } finally {
    await frame.evaluate(contrastDone).catch(() => {});
  }
  return contrastFindings(results);
}
