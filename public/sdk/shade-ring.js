/* The focus ring around a raised button (docs/decisions.md "Focus ring around raised buttons (3 Dec 2026)").
 * Many buttons have a solid shade under them (box-shadow: 0 4px 0 <darker>), and an outline only goes round the
 * button's own box, so the ring sat tight at the top and touched the shade at the bottom: never centred.
 * While such a button has a keyboard focus ring, this draws the same ring (its colour, width and offset) round the
 * button and its shade together, with box-shadow layers, and puts everything back when focus leaves.
 * One file for the whole site: loaded on every page (views/layout.js) and inlined into every game frame
 * (services/frame.js), so the app and every game behave the same. Classic script, no globals but __oombaShadeRing. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.__oombaShadeRing) return;

  // A computed box-shadow layer list ("rgb(1, 2, 3) 0px 4px 0px 0px, ...") split on the commas between layers.
  function layers(s) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < (s || '').length; i++) {
      var c = s[i];
      if (c === '(') depth++; else if (c === ')') depth--;
      if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  // The shade: the first outer layer straight down, with no blur and no spread. Its drop in px, or 0.
  function shadeOf(shadow) {
    if (!shadow || shadow === 'none') return 0;
    var ls = layers(shadow);
    for (var i = 0; i < ls.length; i++) {
      if (/\binset\b/.test(ls[i])) continue;
      var n = ls[i].replace(/(rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]*\)/g, '').match(/-?[\d.]+px|\b0\b/g) || [];
      var v = n.map(function (x) { return parseFloat(x) || 0; });
      if (v.length >= 2 && v[0] === 0 && v[1] > 0 && v[1] <= 12 && !(v[2] > 0) && !(v[3] > 0)) return v[1];
    }
    return 0;
  }
  function opaque(c) { var m = /rgba?\(([^)]*)\)/.exec(c || ''); if (!m) return !!c && c !== 'transparent'; var p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length < 4 || parseFloat(p[3]) > 0; }
  // The colour behind the button, for the gap between it and the ring.
  function behind(el) {
    for (var e = el.parentElement; e; e = e.parentElement) { var b = getComputedStyle(e).backgroundColor; if (opaque(b)) return b; }
    return '#fff';
  }

  var on = null, saved = null;
  function clear() {
    if (!on) return;
    on.style.setProperty('outline', saved.outline, saved.outlineP);
    on.style.setProperty('box-shadow', saved.shadow, saved.shadowP);
    if (!saved.outline) on.style.removeProperty('outline');
    if (!saved.shadow) on.style.removeProperty('box-shadow');
    on = null; saved = null;
  }
  function visible(el) { try { return el.matches(':focus-visible'); } catch (e) { return false; } }
  function apply(el) {
    clear();
    if (!el || el.nodeType !== 1 || !visible(el)) return;
    var cs = getComputedStyle(el);
    var drop = shadeOf(cs.boxShadow);
    var style = cs.outlineStyle;
    if (!drop || style === 'none' || style === 'hidden') return;
    var w = parseFloat(cs.outlineWidth) || 0, off = parseFloat(cs.outlineOffset) || 0, col = cs.outlineColor;
    if (style === 'auto') { w = Math.max(w, 2); off = Math.max(off, 1); }
    if (w <= 0 || off < 0) return;
    var gap = behind(el), base = cs.boxShadow;
    saved = { outline: el.style.getPropertyValue('outline'), outlineP: el.style.getPropertyPriority('outline'),
      shadow: el.style.getPropertyValue('box-shadow'), shadowP: el.style.getPropertyPriority('box-shadow') };
    on = el;
    // Two copies of each ring, one round the button and one round its shade, so their union is even all round.
    var ring = [base];
    if (off > 0) ring.push('0 0 0 ' + off + 'px ' + gap, '0 ' + drop + 'px 0 ' + off + 'px ' + gap);
    ring.push('0 0 0 ' + (off + w) + 'px ' + col, '0 ' + drop + 'px 0 ' + (off + w) + 'px ' + col);
    el.style.setProperty('outline', 'none', 'important');
    el.style.setProperty('box-shadow', ring.join(', '), 'important');
  }
  function again() { var el = on; if (el) { clear(); setTimeout(function () { if (document.activeElement === el) apply(el); }, 0); } }
  document.addEventListener('focusin', function (e) { apply(e.target); }, true);
  document.addEventListener('focusout', function (e) { if (e.target === on) clear(); }, true);
  // A press or a state change can give the button a different shade: read it again afterwards.
  document.addEventListener('keyup', again, true);
  document.addEventListener('click', again, true);
  window.__oombaShadeRing = { shadeOf: shadeOf, layers: layers };
})();
