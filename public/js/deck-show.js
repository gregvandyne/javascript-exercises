// A teacher deck's slideshow (routes/teacher-decks.js GET /decks/:id; docs/decisions.md "Teacher decks (4 Dec 2026)"):
// one slide at a time; the arrow keys, Page Up/Down, Space, Home and End, the buttons, or a swipe move between them;
// F or the button goes full screen. The slide's number is in the address (#3), so a reload or Back keeps the place.
const root = document.getElementById('tdp');
if (root) {
  const D = JSON.parse(document.getElementById('tdp-data').textContent);
  const slides = [...root.querySelectorAll('.tdp-slide')];
  const count = document.getElementById('tdp-count'), prev = document.getElementById('tdp-prev'), next = document.getElementById('tdp-next');
  let i = 0;
  const fromHash = () => { const n = parseInt(location.hash.slice(1), 10); return Number.isFinite(n) && n >= 1 && n <= slides.length ? n - 1 : 0; };
  function show(k, push = true) {
    i = Math.max(0, Math.min(slides.length - 1, k));
    slides.forEach((s, j) => { s.hidden = j !== i; });
    count.textContent = D.of.replace('{n}', String(i + 1));
    prev.disabled = i === 0; next.disabled = i === slides.length - 1;
    if (push) history.replaceState(null, '', `#${i + 1}`);
  }
  prev.addEventListener('click', () => show(i - 1));
  next.addEventListener('click', () => show(i + 1));
  document.getElementById('tdp-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else root.requestFullscreen?.().catch(() => {});
  });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof Element && e.target.closest('input,textarea,select'))) return;
    // (on a right-to-left page the slides move the other way: the left arrow is Next)
    const rtl = document.documentElement.dir === 'rtl';
    const k = rtl && e.key === 'ArrowLeft' ? 'ArrowRight' : rtl && e.key === 'ArrowRight' ? 'ArrowLeft' : e.key;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k)) { e.preventDefault(); show(i + 1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) { e.preventDefault(); show(i - 1); }
    else if (k === 'Home') { e.preventDefault(); show(0); }
    else if (k === 'End') { e.preventDefault(); show(slides.length - 1); }
    else if (k === 'f' || k === 'F') document.getElementById('tdp-full').click();
  });
  let x0 = null;
  root.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
  root.addEventListener('pointerup', e => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50) show(i + ((dx < 0) !== (document.documentElement.dir === 'rtl') ? 1 : -1)); });
  addEventListener('hashchange', () => show(fromHash(), false));
  show(fromHash(), false);
  root.focus();
}
