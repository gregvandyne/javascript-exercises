/* Time Master's pictures: every one drawn here in code as SVG (no image files, no photos), in Oomba's style, after
   Grammar Lab's art module (public/js/grammar-lab-art.js, whose sparkPath and starPath the build puts in front of this
   file, so the brand spark has one source). Colors are theme tokens (--tm-*, light and dark in the page's style) or the
   brand's own (Mint, Leaf, Spark, Ink), the same in both themes. Scenes (intro, mastery, titles) play with the Web
   Animations API from their end still, Grammar Lab's controller(): with reduced motion nothing moves and the still
   shows. Pictures never take pointer events. */
(function (root) {
  'use strict';
  var BRAND = { mint: '#66C792', leaf: '#1F9D63', spark: '#FFD23F', ink: '#141414', cream: '#FFFDF2', sky: '#5AA9D6', coral: '#F28C6B', grape: '#9B8CE0', teal: '#4FB6A8' };
  /** A color: a theme token (var(--tm-k, light)) or a brand color. */
  var TOK = { ink: '#141414', card: '#FFFDF2', bg: '#F4F1E6', line: '#E2DDCB', stone: '#EADFC6', stone2: '#D8C9A8', roof: '#1F9D63', skyA: '#CFE9F7', skyB: '#F4F1E6', ground: '#BFE3C9', win: '#FFF6CF', winOn: '#FFD23F', face: '#FFFDF2', soft: '#F9F6EB', muted: '#5B584F' };
  function c(k) { return BRAND[k] || ('var(--tm-' + k + ', ' + (TOK[k] || '#888') + ')'); }
  function st(fill, stroke, w) { return 'fill="' + (fill === 'none' ? 'none' : c(fill)) + '"' + (stroke ? ' stroke="' + c(stroke) + '" stroke-width="' + (w || 3) + '" stroke-linejoin="round" stroke-linecap="round"' : ''); }
  function wrap(vb, inner, label) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vb + '" ' + (label ? 'role="img" aria-label="' + esc(label) + '"' : 'aria-hidden="true" focusable="false"') + '>' + inner + '</svg>';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  var rad = function (d) { return (d - 90) * Math.PI / 180; };
  var pt = function (cx, cy, r, d) { return [(cx + r * Math.cos(rad(d))).toFixed(1), (cy + r * Math.sin(rad(d))).toFixed(1)]; };
  function reduced() { try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }

  // ---------------------------------------------------------------- a small clock face (for scenes, badges, print)
  /** A clock face at (cx, cy), radius r, showing minutes t (0 to 719). cls: classes for the hands, to spin them. */
  function face(cx, cy, r, t, o) {
    o = o || {};
    var out = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" ' + st(o.fill || 'face', 'ink', Math.max(2, r / 9)) + '/>';
    for (var i = 0; i < 12; i++) {
      var a = pt(cx, cy, r * 0.84, i * 30), b = pt(cx, cy, r * (i % 3 ? 0.74 : 0.66), i * 30);
      out += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + c('ink') + '" stroke-width="' + Math.max(1.2, r / (i % 3 ? 22 : 13)) + '" stroke-linecap="round"/>';
    }
    // the hands a little see-through, as on the game's own clocks, so the marks under them still show
    var mA = (t % 60) * 6, hA = ((t % 720) / 720) * 360;
    var hp = pt(cx, cy, r * 0.48, hA), mp = pt(cx, cy, r * 0.74, mA);
    out += '<line class="' + (o.hcls || '') + '" x1="' + cx + '" y1="' + cy + '" x2="' + hp[0] + '" y2="' + hp[1] + '" stroke="' + c('ink') + '" stroke-width="' + Math.max(2.4, r / 7) + '" stroke-linecap="round" opacity=".8" style="transform-origin:' + cx + 'px ' + cy + 'px"/>';
    out += '<line class="' + (o.mcls || '') + '" x1="' + cx + '" y1="' + cy + '" x2="' + mp[0] + '" y2="' + mp[1] + '" stroke="' + BRAND.leaf + '" stroke-width="' + Math.max(1.8, r / 11) + '" stroke-linecap="round" opacity=".8" style="transform-origin:' + cx + 'px ' + cy + 'px"/>';
    out += '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.max(2, r / 10) + '" fill="' + BRAND.spark + '" stroke="' + c('ink') + '" stroke-width="' + Math.max(1, r / 30) + '"/>';
    return out;
  }

  // ---------------------------------------------------------------- Time Bot
  // A round Mint clock with an Ink rim. Its eyes are Oomba's two "o"s, looking up at the Spark on its antenna at 12
  // o'clock; its arms are the clock's two hands (the short one and the long one). Poses: idle, talk, cheer, think.
  function bot(pose, o) {
    pose = pose || 'idle'; o = o || {};
    var look = pose === 'think' ? [4, -4] : pose === 'cheer' ? [0, -3] : [1, -3];
    var arms = {
      idle: ['M24,92 Q12,104 14,116', 'M96,92 Q110,100 112,112'],
      talk: ['M24,90 Q10,96 8,108', 'M96,88 Q114,84 118,72'],
      cheer: ['M26,80 Q10,60 14,40', 'M94,80 Q110,60 106,40'],
      think: ['M24,92 Q12,104 14,116', 'M92,98 Q76,110 64,104'],
    }[pose] || [];
    var mouth = pose === 'talk' ? '<ellipse class="tm-bot-mouth" cx="60" cy="96" rx="7" ry="5" fill="' + c('ink') + '"/>'
      : pose === 'cheer' ? '<path d="M47,91 Q60,106 73,91 Z" fill="' + c('ink') + '"/>'
        : pose === 'think' ? '<path d="M53,97 Q60,94 68,97" fill="none" stroke="' + c('ink') + '" stroke-width="3.5" stroke-linecap="round"/>'
          : '<path d="M50,93 Q60,101 70,93" fill="none" stroke="' + c('ink') + '" stroke-width="3.5" stroke-linecap="round"/>';
    var ticks = '';
    for (var i = 0; i < 12; i++) { var a = pt(60, 84, 37, i * 30), b = pt(60, 84, i % 3 ? 33 : 30, i * 30); ticks += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + BRAND.leaf + '" stroke-width="' + (i % 3 ? 2 : 3.2) + '" stroke-linecap="round"/>'; }
    var eye = function (x) { return '<g class="tm-bot-eye" style="transform-origin:' + x + 'px 74px"><circle cx="' + x + '" cy="74" r="9.5" fill="#fff" stroke="' + BRAND.ink + '" stroke-width="4"/><circle cx="' + (x + look[0]) + '" cy="' + (74 + look[1]) + '" r="4" fill="' + BRAND.ink + '"/></g>'; };
    var burst = pose === 'cheer' ? [0, 60, 120, 180, 240, 300].map(function (d) { var p1 = pt(60, 16, 16, d), p2 = pt(60, 16, 23, d); return '<line class="tm-bot-ray" x1="' + p1[0] + '" y1="' + p1[1] + '" x2="' + p2[0] + '" y2="' + p2[1] + '" stroke="' + BRAND.spark + '" stroke-width="3.5" stroke-linecap="round"/>'; }).join('') : '';
    var q = pose === 'think' ? '<text x="88" y="30" font-size="22" font-weight="800" fill="' + c('ink') + '" font-family="Bricolage Grotesque, system-ui, sans-serif">?</text>' : '';
    var inner = '<g class="tm-bot tm-bot-' + pose + '">'
      + '<ellipse cx="60" cy="134" rx="30" ry="4.5" fill="' + c('ink') + '" opacity=".12"/>'
      + '<path d="M60,44 L60,28" stroke="' + c('ink') + '" stroke-width="4" stroke-linecap="round"/>'
      + burst + '<path class="tm-bot-spark" style="transform-box:fill-box;transform-origin:center" d="' + sparkPath(60, 17, 11) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'
      + '<path class="tm-bot-arm tm-bot-arm-l" d="' + arms[0] + '" fill="none" stroke="' + BRAND.ink + '" stroke-width="7" stroke-linecap="round"/>'
      + '<path class="tm-bot-arm tm-bot-arm-r" d="' + arms[1] + '" fill="none" stroke="' + BRAND.leaf + '" stroke-width="5" stroke-linecap="round"/>'
      + '<ellipse cx="44" cy="128" rx="10" ry="6" fill="' + BRAND.ink + '"/><ellipse cx="76" cy="128" rx="10" ry="6" fill="' + BRAND.ink + '"/>'
      + '<circle cx="60" cy="84" r="44" fill="' + BRAND.mint + '" stroke="' + BRAND.ink + '" stroke-width="5"/>'
      + '<circle cx="60" cy="84" r="36" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>' + ticks
      + eye(48) + eye(72) + mouth
      + '<circle cx="40" cy="92" r="4.5" fill="' + BRAND.coral + '" opacity=".55"/><circle cx="80" cy="92" r="4.5" fill="' + BRAND.coral + '" opacity=".55"/>'
      + q + '</g>';
    return wrap('0 0 120 140', inner, o.label);
  }

  // ---------------------------------------------------------------- the clock tower
  /** The clock tower: a stone tower with a big face (showing t), a bell under its roof, and a window for each of the
   *  band's levels (lit when done). o: { t, lit: [bool], cls } */
  function towerParts(o) {
    o = o || {};
    var lit = o.lit || [], n = Math.max(lit.length, 4), cols = n > 4 ? 3 : 2, win = '';
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / cols), col = i % cols, x = cols === 3 ? 67 + col * 24 : 76 + col * 30, y = 236 - row * 34;
      win += '<rect class="tm-win' + (lit[i] ? ' tm-win-on' : '') + '" x="' + x + '" y="' + y + '" width="18" height="24" rx="9" ' + st(lit[i] ? 'winOn' : 'win', 'ink', 2.5) + '/>';
      if (lit[i]) win += '<path d="' + starPath(x + 9, y + 13, 6) + '" fill="' + BRAND.ink + '" opacity=".75"/>';
    }
    return '<path d="M60,300 L60,108 L140,108 L140,300 Z" ' + st('stone', 'ink', 4) + '/>'
      + '<path d="M60 150 H140 M60 200 H140 M60 250 H140" stroke="' + c('stone2') + '" stroke-width="3"/>'
      + '<path d="M70,108 L70,70 L130,70 L130,108" ' + st('stone2', 'ink', 4) + '/>'
      + '<path d="M84,104 L84,84 Q100,70 116,84 L116,104 Z" fill="' + c('ink') + '" opacity=".85"/>'
      + '<g class="tm-bell" style="transform-origin:100px 82px"><path d="M91,100 Q91,86 100,84 Q109,86 109,100 Z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><circle cx="100" cy="102" r="2.6" fill="' + BRAND.ink + '"/></g>'
      + '<path d="M58,72 L100,26 L142,72 Z" ' + st('roof', 'ink', 4) + '/>'
      + '<path d="' + sparkPath(100, 16, 10) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>'
      + '<g class="tm-towerface">' + face(100, 150, 30, o.t === undefined ? 180 : o.t, { hcls: 'tm-hh', mcls: 'tm-mh' }) + '</g>'
      + win
      + '<path class="tm-door" d="M86,300 L86,276 Q100,262 114,276 L114,300 Z" ' + st('roof', 'ink', 3) + '/>';
  }
  function tower(o) {
    o = o || {};
    var sky = '<rect x="0" y="0" width="200" height="300" fill="' + c('skyA') + '"/><circle class="tm-sun" cx="164" cy="44" r="16" fill="' + BRAND.spark + '" opacity=".9"/>'
      + '<path d="M0,286 Q50,272 100,284 T200,280 V300 H0 Z" fill="' + c('ground') + '"/>';
    return wrap('0 0 200 300', (o.bare ? '' : sky) + towerParts(o), o.label);
  }

  // ---------------------------------------------------------------- small things: a bus, an oven, a screen...
  var V = {
    bus: function () { return '<rect x="40" y="58" width="160" height="62" rx="14" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="4"/>' + [56, 92, 128].map(function (x) { return '<rect x="' + x + '" y="68" width="28" height="22" rx="5" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; }).join('') + '<rect x="166" y="68" width="22" height="40" rx="5" fill="' + c('card') + '" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="76" cy="122" r="12" fill="' + BRAND.ink + '"/><circle cx="168" cy="122" r="12" fill="' + BRAND.ink + '"/><circle cx="76" cy="122" r="4" fill="#ddd"/><circle cx="168" cy="122" r="4" fill="#ddd"/><rect x="18" y="48" width="6" height="84" fill="' + BRAND.ink + '"/><rect x="8" y="34" width="26" height="18" rx="4" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; },
    oven: function () { return '<rect x="62" y="40" width="116" height="100" rx="10" fill="' + c('soft') + '" stroke="' + BRAND.ink + '" stroke-width="4"/><rect x="74" y="66" width="92" height="60" rx="6" fill="' + BRAND.ink + '"/><rect x="80" y="72" width="80" height="48" rx="4" fill="' + BRAND.coral + '" opacity=".75"/><path d="M96,108 h48 v-12 q-24,-14 -48,0 z" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><circle cx="120" cy="92" r="4" fill="#E24B4B"/>' + [86, 106, 126, 146].map(function (x) { return '<circle cx="' + x + '" cy="53" r="5" fill="' + c('card') + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>'; }).join('') + '<path class="tm-steam" d="M110 34 q-6 -8 0 -16 q6 -8 0 -16 M130 34 q-6 -8 0 -16 q6 -8 0 -16" fill="none" stroke="' + c('muted') + '" stroke-width="3" stroke-linecap="round" opacity=".6"/>'; },
    movie: function () { return '<rect x="30" y="26" width="180" height="96" rx="8" fill="' + BRAND.ink + '"/><rect x="38" y="34" width="164" height="80" rx="4" fill="' + BRAND.sky + '"/><path d="M38,114 L90,68 L120,92 L150,62 L202,114 Z" fill="' + BRAND.leaf + '"/><circle cx="170" cy="52" r="10" fill="' + BRAND.spark + '"/>' + [44, 84, 124, 164].map(function (x) { return '<path d="M' + x + ' 150 q0 -16 16 -16 q16 0 16 16 z" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>'; }).join(''); },
    bell: function () { return '<path d="M60,148 V64 L120,30 L180,64 V148 Z" fill="' + c('stone') + '" stroke="' + BRAND.ink + '" stroke-width="4"/><rect x="104" y="112" width="32" height="36" rx="4" fill="' + BRAND.leaf + '" stroke="' + BRAND.ink + '" stroke-width="3"/><g class="tm-ring" style="transform-origin:120px 54px"><path d="M104,92 Q104,62 120,58 Q136,62 136,92 Z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="120" cy="96" r="4" fill="' + BRAND.ink + '"/></g><path d="M86 68 q-10 6 -12 16 M154 68 q10 6 12 16" fill="none" stroke="' + BRAND.ink + '" stroke-width="3" stroke-linecap="round"/>'; },
    practice: function () { return '<path d="M0,132 H240 V160 H0 Z" fill="' + BRAND.mint + '"/><path d="M150,132 V60 H220 V132" fill="none" stroke="' + BRAND.ink + '" stroke-width="4"/><path d="M150 60 L170 80 L190 60 L210 80 L220 70 M150 90 L220 90 M150 112 L220 112" fill="none" stroke="' + c('muted') + '" stroke-width="2" opacity=".7"/><circle class="tm-ball" cx="80" cy="112" r="20" fill="' + c('card') + '" stroke="' + BRAND.ink + '" stroke-width="4"/><path d="M80,98 l8,6 -3,10 h-10 l-3,-10 z" fill="' + BRAND.ink + '"/><path d="M30,40 h26 l6,10 h-32 z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="36" cy="58" r="8" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; },
    lunch: function () { return '<rect x="34" y="60" width="172" height="76" rx="14" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="4"/><circle cx="84" cy="96" r="24" fill="' + c('card') + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M70,98 q14,-16 28,0 q-14,10 -28,0 z" fill="' + BRAND.leaf + '"/><circle cx="150" cy="84" r="13" fill="#E24B4B" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M150,71 q4,-8 10,-8" fill="none" stroke="' + BRAND.leaf + '" stroke-width="3"/><rect x="132" y="104" width="40" height="22" rx="4" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; },
    book: function () { return '<path d="M120,44 Q86,30 46,40 V132 Q86,122 120,136 Q154,122 194,132 V40 Q154,30 120,44 Z" fill="' + c('card') + '" stroke="' + BRAND.ink + '" stroke-width="4"/><path d="M120,44 V136" stroke="' + BRAND.ink + '" stroke-width="3"/>' + [60, 76, 92].map(function (y) { return '<path d="M60 ' + y + ' Q86 ' + (y - 6) + ' 108 ' + y + ' M132 ' + y + ' Q156 ' + (y - 6) + ' 180 ' + y + '" fill="none" stroke="' + c('muted') + '" stroke-width="3" stroke-linecap="round"/>'; }).join('') + '<path d="' + starPath(170, 30, 10) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2"/>'; },
    park: function () { return '<path d="M0,128 Q120,112 240,128 V160 H0 Z" fill="' + BRAND.mint + '"/><rect x="64" y="70" width="12" height="62" fill="#8A5A2B"/><circle cx="70" cy="58" r="34" fill="' + BRAND.leaf + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M140,132 L160,72 L180,132" fill="none" stroke="' + BRAND.ink + '" stroke-width="4"/><path d="M146 116 H174 M150 100 H170" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="206" cy="34" r="14" fill="' + BRAND.spark + '"/>'; },
    bath: function () { return '<path d="M40,82 H200 V102 Q200,136 166,136 H74 Q40,136 40,102 Z" fill="' + c('card') + '" stroke="' + BRAND.ink + '" stroke-width="4"/>' + [[80, 70, 12], [104, 62, 9], [150, 70, 13], [128, 56, 7]].map(function (b) { return '<circle cx="' + b[0] + '" cy="' + b[1] + '" r="' + b[2] + '" fill="' + BRAND.sky + '" opacity=".55" stroke="' + BRAND.ink + '" stroke-width="2"/>'; }).join('') + '<path d="M176,82 V40 Q176,30 186,30 H196" fill="none" stroke="' + BRAND.ink + '" stroke-width="4"/><path d="M168,74 q6,-10 14,-4 q0,10 -14,4 z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2"/>'; },
    // Plan Ahead's places: the dentist, a birthday party, a swim lesson, Grandma's house, a piano lesson, the zoo
    tooth: function () { return '<rect x="30" y="118" width="180" height="22" rx="8" fill="' + BRAND.sky + '" opacity=".5"/><path d="M92,40 Q120,28 148,40 Q170,50 162,82 Q156,104 150,128 Q146,140 138,128 L128,98 Q120,90 112,98 L102,128 Q94,140 90,128 Q84,104 78,82 Q70,50 92,40 Z" fill="#fff" stroke="' + BRAND.ink + '" stroke-width="4" stroke-linejoin="round"/><path d="M100,56 Q108,50 116,54" fill="none" stroke="' + BRAND.sky + '" stroke-width="4" stroke-linecap="round"/><path d="' + sparkPath(178, 44, 11) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><path d="' + sparkPath(62, 62, 7) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2"/>'; },
    party: function () { return [[52, 44, BRAND.coral], [80, 30, BRAND.sky], [178, 38, BRAND.grape]].map(function (b) { return '<path d="M' + b[0] + ' ' + (b[1] + 26) + ' Q' + (b[0] + 4) + ' ' + (b[1] + 50) + ' ' + (b[0] + 18) + ' 96" fill="none" stroke="' + BRAND.ink + '" stroke-width="2"/><ellipse cx="' + b[0] + '" cy="' + b[1] + '" rx="15" ry="19" fill="' + b[2] + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; }).join('') + '<rect x="84" y="96" width="76" height="40" rx="6" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="4"/><path d="M84,110 Q94,120 103,110 Q113,120 122,110 Q132,120 141,110 Q151,120 160,110" fill="none" stroke="' + BRAND.coral + '" stroke-width="4"/>' + [104, 122, 140].map(function (x) { return '<rect x="' + (x - 3) + '" y="78" width="6" height="18" rx="2" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="2"/><path d="M' + x + ',68 q5,6 0,10 q-5,-4 0,-10 z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="1.5"/>'; }).join('') + '<path d="M30,140 H210" stroke="' + BRAND.ink + '" stroke-width="4" stroke-linecap="round"/>'; },
    pool: function () { return '<rect x="20" y="70" width="200" height="74" rx="12" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="4"/>' + [92, 116].map(function (y) { return '<path d="M30 ' + y + ' q15,-8 30,0 t30,0 t30,0 t30,0 t30,0 t30,0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>'; }).join('') + '<path d="M60,70 V34 M84,70 V34 M60,44 H84 M60,58 H84" fill="none" stroke="' + BRAND.ink + '" stroke-width="4" stroke-linecap="round"/><circle cx="160" cy="96" r="12" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M146,108 q14,10 30,0" fill="none" stroke="' + BRAND.ink + '" stroke-width="3" stroke-linecap="round"/><path d="M174,92 l18,-10 M146,92 l-16,-8" stroke="' + BRAND.ink + '" stroke-width="4" stroke-linecap="round"/>'; },
    house: function () { return '<path d="M0,136 Q120,124 240,136 V160 H0 Z" fill="' + BRAND.mint + '"/><path d="M64,136 V78 L120,40 L176,78 V136 Z" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="4" stroke-linejoin="round"/><path d="M52,84 L120,32 L188,84" fill="none" stroke="' + BRAND.coral + '" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><rect x="108" y="100" width="24" height="36" rx="4" fill="' + BRAND.leaf + '" stroke="' + BRAND.ink + '" stroke-width="3"/>' + [80, 146].map(function (x) { return '<rect x="' + x + '" y="88" width="20" height="20" rx="3" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; }).join('') + '<path d="M196,118 q8,-18 16,0 q-8,8 -16,0 z" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="2"/><path d="M204,124 V136" stroke="' + BRAND.leaf + '" stroke-width="3"/>'; },
    piano: function () { var keys = ''; for (var i = 0; i < 9; i++) keys += '<rect x="' + (36 + i * 19) + '" y="74" width="19" height="56" fill="#fff" stroke="' + BRAND.ink + '" stroke-width="2.5"/>'; [0, 1, 3, 4, 5, 7].forEach(function (i) { keys += '<rect x="' + (49 + i * 19) + '" y="74" width="12" height="32" rx="2" fill="' + BRAND.ink + '"/>'; }); return '<rect x="28" y="52" width="187" height="86" rx="10" fill="' + BRAND.leaf + '" stroke="' + BRAND.ink + '" stroke-width="4"/>' + keys + '<path d="M178,40 V20 l14,-4 V36" fill="none" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="173" cy="40" r="6" fill="' + BRAND.ink + '"/><circle cx="187" cy="36" r="6" fill="' + BRAND.ink + '"/>'; },
    zoo: function () { return '<path d="M0,134 Q120,122 240,134 V160 H0 Z" fill="' + BRAND.mint + '"/><path d="M96,136 L100,96 M126,136 L122,96 M140,136 L142,98 M108,136 L110,100" stroke="' + BRAND.ink + '" stroke-width="6" stroke-linecap="round"/><ellipse cx="120" cy="96" rx="30" ry="16" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M138,90 L156,40 L168,44 L150,96 Z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3" stroke-linejoin="round"/><ellipse cx="166" cy="36" rx="13" ry="8" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="168" cy="34" r="2" fill="' + BRAND.ink + '"/><path d="M158,28 v-8 M164,26 v-8" stroke="' + BRAND.ink + '" stroke-width="3" stroke-linecap="round"/>' + [[112, 90], [126, 100], [148, 64], [104, 100]].map(function (d) { return '<circle cx="' + d[0] + '" cy="' + d[1] + '" r="4" fill="#B5762E"/>'; }).join('') + '<rect x="36" y="70" width="12" height="66" fill="#8A5A2B"/><circle cx="42" cy="58" r="26" fill="' + BRAND.leaf + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; },
    moon: function () { return '<rect width="240" height="160" fill="#26305A"/><path d="M150,30 a40,40 0,1 0,30 62 a32,32 0,1 1,-30 -62 z" fill="' + BRAND.spark + '"/>' + [[40, 30], [80, 60], [60, 110], [200, 120], [120, 40]].map(function (s) { return '<path d="' + starPath(s[0], s[1], 6) + '" fill="#fff"/>'; }).join(''); },
  };
  /** A small story picture (240 x 160): bus, oven, movie, bell, practice, lunch, book, park, bath, moon, and Plan
   *  Ahead's tooth, party, pool, house, piano and zoo. */
  function vignette(k, o) {
    o = o || {};
    var draw = V[k] || V.bell;
    return wrap('0 0 240 160', '<rect width="240" height="160" rx="18" fill="' + c('soft') + '"/><g class="tm-vig tm-vig-' + k + '">' + draw() + '</g>', o.label);
  }
  var STORY_PIC = { early: 'bell', lunch: 'lunch', busTo: 'bus', busFrom: 'bus', practice: 'practice', game: 'practice', cake: 'oven', dinner: 'oven', movieEnd: 'movie', movieStart: 'movie', fixSnack: 'lunch', fixRead: 'book', fixPark: 'park', fixBus: 'bus', fixLunch: 'lunch', fixBath: 'bath' };

  // ---------------------------------------------------------------- badges and titles
  var MOTIF = {
    oclockStar: function () { return face(60, 58, 24, 0) + '<path d="' + starPath(86, 32, 11) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>'; },
    halfHero: function () { return '<path d="M60,34 a24,24 0,0 1,0 48 z" fill="' + BRAND.sky + '" opacity=".5"/>' + face(60, 58, 24, 390, { fill: 'none' }) + '<path d="M30,92 q30,-12 60,0" fill="none" stroke="' + BRAND.coral + '" stroke-width="5" stroke-linecap="round"/>'; },
    dayParts: function () { return '<circle cx="60" cy="58" r="26" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M60,32 a26,26 0,0 1,0 52 z" fill="#26305A"/><circle cx="48" cy="54" r="9" fill="' + BRAND.spark + '"/><path d="M72,46 a9,9 0,1 0,8 14 a7,7 0,1 1,-8 -14 z" fill="' + BRAND.spark + '"/>'; },
    dayOrder: function () { return [0, 1, 2].map(function (i) { return '<rect x="' + (30 + i * 22) + '" y="' + (70 - i * 14) + '" width="20" height="' + (16 + i * 14) + '" rx="4" fill="' + [BRAND.sky, BRAND.mint, BRAND.spark][i] + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><text x="' + (40 + i * 22) + '" y="' + (84 - i * 2) + '" text-anchor="middle" font-size="12" font-weight="800" fill="' + BRAND.ink + '" font-family="system-ui,sans-serif">' + (i + 1) + '</text>'; }).join(''); },
    quarterMaster: function () { return '<circle cx="60" cy="58" r="26" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M60,58 V32 A26,26 0,0 1,86 58 Z" fill="' + BRAND.leaf + '"/><path d="M60,58 L34,58 A26,26 0,0 1,60 32 Z" fill="' + BRAND.sky + '" opacity=".6"/><circle cx="60" cy="58" r="3.5" fill="' + BRAND.ink + '"/>'; },
    minuteMaster: function () { var s = ''; for (var i = 0; i < 60; i++) { var a = pt(60, 58, 26, i * 6), b = pt(60, 58, i % 5 ? 23 : 19, i * 6); s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + BRAND.ink + '" stroke-width="' + (i % 5 ? 1 : 2.4) + '"/>'; } return '<circle cx="60" cy="58" r="28" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="3"/>' + s + '<circle cx="78" cy="40" r="11" fill="none" stroke="' + BRAND.leaf + '" stroke-width="4"/><path d="M86,48 l10,10" stroke="' + BRAND.leaf + '" stroke-width="5" stroke-linecap="round"/>'; },
    elapsedExpert: function () { return '<path d="M24,70 H96" stroke="' + BRAND.ink + '" stroke-width="4" stroke-linecap="round"/><rect x="40" y="62" width="40" height="16" rx="4" fill="' + BRAND.mint + '" opacity=".8"/><path d="M60,54 V86" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M40,46 Q60,22 80,46" fill="none" stroke="' + BRAND.coral + '" stroke-width="4" stroke-linecap="round"/><path d="M74,38 l7,9 -10,2" fill="none" stroke="' + BRAND.coral + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="70" r="5" fill="' + BRAND.leaf + '"/><circle cx="80" cy="70" r="5" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2"/>'; },
    dayPlanner: function () { return '<rect x="34" y="34" width="52" height="54" rx="8" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="3"/><rect x="34" y="34" width="52" height="14" rx="6" fill="' + BRAND.coral + '"/>' + [56, 68, 80].map(function (y) { return '<path d="M42 ' + y + ' l4 4 7 -8" fill="none" stroke="' + BRAND.leaf + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 ' + y + ' H78" stroke="' + BRAND.ink + '" stroke-width="2.5" stroke-linecap="round"/>'; }).join(''); },
    // Plan Ahead: a plan strip of three blocks, counted back from a flag to a clock
    planAhead: function () { return '<rect x="26" y="66" width="68" height="16" rx="4" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><rect x="26" y="66" width="22" height="16" rx="4" fill="' + BRAND.mint + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><rect x="48" y="66" width="22" height="16" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><rect x="70" y="66" width="24" height="16" rx="4" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/><path d="M94,66 V36 L106,42 L94,48" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="2.5" stroke-linejoin="round"/>' + face(40, 44, 14, 520) + '<path d="M70,92 Q50,104 30,92" fill="none" stroke="' + BRAND.leaf + '" stroke-width="3.5" stroke-linecap="round"/><path d="M30,92 l7,-2 M30,92 l3,6" stroke="' + BRAND.leaf + '" stroke-width="3.5" stroke-linecap="round"/>'; },
    explorer: function () { return '<circle cx="60" cy="58" r="26" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="3"/><path d="M60,36 L67,58 L60,80 L53,58 Z" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="2"/><path d="M60,58 L67,58 L60,80 Z" fill="' + BRAND.sky + '"/><circle cx="60" cy="58" r="3" fill="' + BRAND.ink + '"/>'; },
    master: function () { return '<path d="M32,74 L36,40 L50,56 L60,34 L70,56 L84,40 L88,74 Z" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3" stroke-linejoin="round"/>' + face(60, 66, 12, 0) ; },
  };
  /** A badge: a round medal with a ribbon and its own clock motif. Locked: outline only. */
  function badge(id, o) {
    o = o || {};
    var on = !o.locked, ring = id === 'master' || id === 'explorer' ? BRAND.grape : BRAND.leaf;
    var inner = '<g class="tm-badge' + (on ? '' : ' tm-badge-off') + '">'
      + '<path d="M38 92 L28 136 L44 128 L52 142 L60 104 M82 92 L92 136 L76 128 L68 142 L60 104" fill="' + (on ? BRAND.coral : 'none') + '" stroke="' + c('ink') + '" stroke-width="3" stroke-linejoin="round"/>'
      + '<circle cx="60" cy="60" r="44" fill="' + (on ? ring : c('soft')) + '" stroke="' + c('ink') + '" stroke-width="4"/>'
      + '<circle cx="60" cy="60" r="35" fill="' + (on ? BRAND.cream : c('soft')) + '" stroke="' + c('ink') + '" stroke-width="2.5"' + (on ? '' : ' stroke-dasharray="4 4"') + '/>'
      + '<g' + (on ? '' : ' opacity=".28"') + '>' + (MOTIF[id] || MOTIF.oclockStar)() + '</g>'
      + (on ? '<path class="tm-badge-spark" style="transform-box:fill-box;transform-origin:center" d="' + sparkPath(98, 20, 10) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>' : '')
      + '</g>';
    return wrap('0 0 120 150', inner, o.label);
  }

  // ---------------------------------------------------------------- band covers (800 x 450)
  function cover(band, o) {
    o = o || {};
    var k2 = band === 'k2';
    var sky = '<rect width="800" height="450" fill="' + (k2 ? '#CFE9F7' : '#DDEFE3') + '"/>'
      + '<circle cx="' + (k2 ? 690 : 110) + '" cy="80" r="46" fill="' + BRAND.spark + '"/>'
      + '<path d="M0,380 Q200,340 400,370 T800,360 V450 H0 Z" fill="' + BRAND.mint + '"/>';
    var t = '<g transform="translate(' + (k2 ? 300 : 470) + ' 20) scale(1.38)">' + towerParts({ t: k2 ? 180 : 585, lit: k2 ? [1, 1, 0, 0] : [1, 1, 1, 0, 0, 0] }) + '</g>';
    var b = '<g transform="translate(' + (k2 ? 90 : 640) + ' 210) scale(1.5)">' + bot(k2 ? 'cheer' : 'idle').replace(/^<svg[^>]*>|<\/svg>$/g, '') + '</g>';
    var extra = k2
      ? '<circle cx="610" cy="360" r="34" fill="' + BRAND.coral + '" stroke="' + BRAND.ink + '" stroke-width="5"/><path d="M576 360 h68 M610 326 v68" stroke="' + BRAND.cream + '" stroke-width="5"/><rect x="660" y="318" width="56" height="56" rx="8" fill="' + BRAND.sky + '" stroke="' + BRAND.ink + '" stroke-width="5"/><rect x="690" y="270" width="50" height="50" rx="8" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="5"/>'
      : '<g transform="translate(40 150)"><rect width="380" height="70" rx="16" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="5"/><path d="M30,44 H350" stroke="' + BRAND.ink + '" stroke-width="5" stroke-linecap="round"/>' + [30, 190, 350].map(function (x) { return '<path d="M' + x + ' 32 V56" stroke="' + BRAND.ink + '" stroke-width="5"/>'; }).join('') + '<rect x="150" y="32" width="122" height="24" rx="6" fill="' + BRAND.mint + '" opacity=".85"/><circle cx="150" cy="44" r="10" fill="' + BRAND.leaf + '" stroke="' + BRAND.ink + '" stroke-width="3"/><circle cx="272" cy="44" r="10" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/></g>'
        + '<g transform="translate(60 260) scale(1.3)">' + V.bus() + '</g>'
        + '<g transform="translate(330 270)"><circle cx="40" cy="48" r="38" fill="' + BRAND.cream + '" stroke="' + BRAND.ink + '" stroke-width="5"/><rect x="32" y="0" width="16" height="12" rx="3" fill="' + BRAND.ink + '"/><path d="M40,48 L40,22" stroke="' + BRAND.coral + '" stroke-width="5" stroke-linecap="round"/><path d="M40,48 L58,58" stroke="' + BRAND.ink + '" stroke-width="5" stroke-linecap="round"/></g>';
    return wrap('0 0 800 450', sky + extra + t + b, o.label);
  }

  // ---------------------------------------------------------------- scenes (animated, with a still end)
  function controller(el, cls, html, plan, opts) {
    opts = opts || {};
    var box = document.createElement('div');
    box.className = 'tm-scene ' + cls;
    if (opts.label) { box.setAttribute('role', 'img'); box.setAttribute('aria-label', opts.label); } else box.setAttribute('aria-hidden', 'true');
    box.innerHTML = html;
    el.appendChild(box);
    var anims = [], resolveDone, finished = new Promise(function (r) { resolveDone = r; });
    var still = function () { return !!opts.still || reduced(); };
    function done() { box.dataset.tmState = 'done'; resolveDone(api); }
    function play() {
      anims.forEach(function (a) { a.cancel(); }); anims = [];
      box.dataset.tmMotion = still() ? 'still' : 'full';
      if (still() || typeof box.animate !== 'function') return done();
      box.dataset.tmState = 'playing';
      plan(box).forEach(function (s) { if (s[0]) anims.push(s[0].animate(s[1], Object.assign({ fill: 'backwards', easing: 'ease-out' }, s[2]))); });
      var mine = anims;
      Promise.all(mine.map(function (a) { return a.finished; })).then(function () { if (mine === anims) done(); }, function () { /* replayed or gone */ });
    }
    var api = {
      root: box,
      get finished() { return finished; },
      replay: function () { finished = new Promise(function (r) { resolveDone = r; }); play(); return api; },
      finish: function () { anims.forEach(function (a) { try { a.finish(); } catch (e) { /* gone */ } }); return api; },
      destroy: function () { anims.forEach(function (a) { a.cancel(); }); anims = []; box.remove(); },
      get state() { return box.dataset.tmState; },
    };
    box.dataset.tmState = 'playing';
    play();
    return api;
  }
  var $ = function (r, s) { return r.querySelector(s); };
  var $$ = function (r, s) { return Array.prototype.slice.call(r.querySelectorAll(s)); };
  var POP = 'cubic-bezier(.34,1.56,.64,1)';
  function inner(svg) { return svg.replace(/^<svg[^>]*>|<\/svg>$/g, ''); }

  /** A level's intro: the tower's door opens, Time Bot steps out, and the big face's hands turn to the level's time. */
  function mountIntro(el, o) {
    o = o || {};
    var html = wrap('0 0 360 300', '<rect width="360" height="300" rx="24" fill="' + c('skyA') + '"/><path d="M0,270 Q180,250 360,268 V300 H0 Z" fill="' + c('ground') + '"/><g transform="translate(40 -4)">' + towerParts({ t: o.t === undefined ? 0 : o.t, lit: o.lit }) + '</g><g class="tm-in-bot" transform="translate(222 150) scale(1.05)">' + inner(bot('talk')) + '</g>');
    return controller(el, 'tm-intro', html, function (r) {
      return [
        [$(r, '.tm-door'), [{ opacity: 0.15 }, { opacity: 1 }], { duration: 500 }],
        [$(r, '.tm-in-bot'), [{ transform: 'translate(132px, 166px) scale(.3)', opacity: 0 }, { transform: 'translate(222px, 150px) scale(1.05)', opacity: 1 }], { duration: 760, delay: 260, easing: POP }],
        [$(r, '.tm-mh'), [{ transform: 'rotate(-360deg)' }, { transform: 'rotate(0deg)' }], { duration: 1100, delay: 200, easing: 'ease-in-out' }],
        [$(r, '.tm-hh'), [{ transform: 'rotate(-30deg)' }, { transform: 'rotate(0deg)' }], { duration: 1100, delay: 200, easing: 'ease-in-out' }],
      ];
    }, o);
  }
  /** A level done: the hands sweep up to 12, the bell swings, stars fly into the face and the badge pops up. */
  function mountMastery(el, o) {
    o = o || {};
    var stars = [0, 1, 2].map(function (i) { return '<path class="tm-ms-star" data-i="' + i + '" d="' + starPath(150 + i * 40, 238, 16) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="3"/>'; }).join('');
    var html = wrap('0 0 360 300', '<rect width="360" height="300" rx="24" fill="' + c('skyA') + '"/><g transform="translate(-6 -6) scale(.96)">' + towerParts({ t: 0, lit: o.lit }) + '</g>' + stars
      + (o.badge ? '<g class="tm-ms-badge" transform="translate(236 70) scale(.9)">' + inner(badge(o.badge)) + '</g>' : '<g class="tm-ms-badge" transform="translate(236 110) scale(.9)">' + inner(bot('cheer')) + '</g>'));
    return controller(el, 'tm-mastery', html, function (r) {
      var out = [
        [$(r, '.tm-mh'), [{ transform: 'rotate(-270deg)' }, { transform: 'rotate(0)' }], { duration: 900, easing: 'ease-in-out' }],
        [$(r, '.tm-hh'), [{ transform: 'rotate(-90deg)' }, { transform: 'rotate(0)' }], { duration: 900, easing: 'ease-in-out' }],
        [$(r, '.tm-bell'), [{ transform: 'rotate(18deg)' }, { transform: 'rotate(-14deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(0)' }], { duration: 900, delay: 700 }],
        [$(r, '.tm-ms-badge'), [{ opacity: 0, transform: (o.badge ? 'translate(236px, 70px)' : 'translate(236px, 110px)') + ' scale(.2)' }, { opacity: 1, transform: (o.badge ? 'translate(236px, 70px)' : 'translate(236px, 110px)') + ' scale(.9)' }], { duration: 600, delay: 1200, easing: POP }],
      ];
      $$(r, '.tm-ms-star').forEach(function (s, i) { out.push([s, [{ transform: 'translate(' + (-50 - i * 40) + 'px, -90px) scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: 400 + i * 180, easing: POP }]); });
      return out;
    }, o);
  }
  /** A title: Time Explorer (K-2 done: Time Bot with a compass and a sash) or Time Master (3-5 done: a crown, the
   *  tower's bell ringing). */
  function mountTitle(el, o) {
    o = o || {};
    var master = o.title === 'master';
    var rays = ''; for (var i = 0; i < 12; i++) { var a = pt(180, 140, 70, i * 30), b = pt(180, 140, 120, i * 30); rays += '<line class="tm-ti-ray" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + BRAND.spark + '" stroke-width="8" stroke-linecap="round" opacity=".8"/>'; }
    var html = wrap('0 0 360 300', '<rect width="360" height="300" rx="24" fill="' + (master ? '#2E2A55' : c('skyA')) + '"/>' + rays
      + (master ? '<g transform="translate(250 40) scale(.55)">' + towerParts({ t: 0, lit: [1, 1, 1, 1, 1, 1] }) + '</g>' : '')
      + '<g class="tm-ti-bot" transform="translate(120 70) scale(1.6)">' + inner(bot('cheer')) + '</g>'
      + (master ? '<g class="tm-ti-crown" transform="translate(146 30) scale(.6)">' + MOTIF.master() + '</g>' : '<path class="tm-ti-sash" d="M136,178 L230,222" stroke="' + BRAND.coral + '" stroke-width="14" stroke-linecap="round"/><g class="tm-ti-crown" transform="translate(40 190) scale(.8)">' + MOTIF.explorer() + '</g>'));
    return controller(el, 'tm-title-scene', html, function (r) {
      var out = [[$(r, '.tm-ti-bot'), [{ transform: 'translate(120px, 150px) scale(1.2)', opacity: 0 }, { transform: 'translate(120px, 70px) scale(1.6)', opacity: 1 }], { duration: 700, easing: POP }],
        [$(r, '.tm-ti-crown'), [{ opacity: 0, transform: master ? 'translate(146px, -40px) scale(.6)' : 'translate(40px, 260px) scale(.8)' }, { opacity: 1, transform: master ? 'translate(146px, 30px) scale(.6)' : 'translate(40px, 190px) scale(.8)' }], { duration: 600, delay: 600, easing: POP }]];
      $$(r, '.tm-ti-ray').forEach(function (x, i) { out.push([x, [{ opacity: 0 }, { opacity: 0.8 }], { duration: 300, delay: 300 + i * 50 }]); });
      if (master) out.push([$(r, '.tm-bell'), [{ transform: 'rotate(20deg)' }, { transform: 'rotate(-16deg)' }, { transform: 'rotate(10deg)' }, { transform: 'rotate(0)' }], { duration: 1000, delay: 900 }]);
      return out;
    }, o);
  }

  root.TimeArt = {
    BRAND: BRAND, face: function (t, o) { return wrap('0 0 100 100', face(50, 50, 44, t, o)); }, bot: bot, tower: tower, vignette: vignette,
    STORY_PIC: STORY_PIC, badge: badge, cover: cover, mountIntro: mountIntro, mountMastery: mountMastery, mountTitle: mountTitle,
    reduced: reduced, star: function (on) { return wrap('0 0 24 24', '<path d="' + starPath(12, 12.5, 11) + '" fill="' + (on ? BRAND.spark : 'none') + '" stroke="' + c('ink') + '" stroke-width="1.8" stroke-linejoin="round"/>'); },
    spark: function () { return wrap('0 0 40 40', '<path d="' + sparkPath(20, 20, 17) + '" fill="' + BRAND.spark + '" stroke="' + BRAND.ink + '" stroke-width="2.5"/>'); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
