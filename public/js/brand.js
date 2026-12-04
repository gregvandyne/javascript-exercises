// The brand form on the settings pages (views/brand-settings.js): a logo picked is turned into a PNG here, at most 512
// pixels on its longest side, and sent in the form (the server takes a PNG and nothing else: services/brands.js
// checkLogo); the small preview follows the preset and colours as they change. Without this script the form still
// saves everything but a new logo.
import { $$, t } from '/js/app.js';

const MAX = 512;

/** A picked file -> 'data:image/png;base64,...', no side over MAX. An SVG without a size is drawn MAX wide. */
async function toPng(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || MAX, h = img.naturalHeight || MAX;
    const k = Math.min(1, MAX / Math.max(w, h));
    w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

for (const form of $$('form.brand-form')) {
  const file = form.querySelector('[data-brand-logo]'), hidden = form.querySelector('input[name="logoPng"]');
  const err = file && form.querySelector(`#${file.id}-err`);
  if (file && hidden) file.addEventListener('change', async () => {
    hidden.value = ''; if (err) err.textContent = '';
    const f = file.files && file.files[0]; if (!f) return;
    try { hidden.value = await toPng(f); } catch { if (err) err.textContent = t('js.brand.badLogo'); file.value = ''; }
  });

  // The preview: the preset's ground and ink, and the main colour (the preset's own unless "Use my own colours").
  let presets = {}; try { presets = JSON.parse(form.dataset.presets || '{}'); } catch { /* no preview updates */ }
  const box = form.querySelector('.brand-preview');
  const sync = () => {
    const p = presets[form.elements.preset && form.elements.preset.value]; if (!p || !box) return;
    const own = form.elements.ownColors && form.elements.ownColors.checked;
    const main = own ? form.elements.color1.value : `#${p.accent}`;
    const font = form.elements.font && form.elements.font.value;
    box.style.background = `#${p.bg}`; box.style.color = `#${p.ink}`;
    const set = (sel, prop, v) => { const el = box.querySelector(sel); if (el) el.style[prop] = v; };
    set('.bp-band', 'background', main);
    set('.bp-title', 'color', `#${p.ink}`);
    set('.bp-word', 'color', main);
    set('.bp-title', 'fontFamily', `"${font || p.heading}", Arial, sans-serif`);
    set('.bp-body', 'fontFamily', `"${font || p.body}", Arial, sans-serif`);
    for (const i of $$('.brand-swatches input', form)) i.disabled = !own;
  };
  form.addEventListener('input', sync); form.addEventListener('change', sync); sync();
  // A preset picked while its own colours are in use: the colour boxes show the new preset's, ready to change.
  if (form.elements.preset) form.elements.preset.addEventListener('change', () => {
    const p = presets[form.elements.preset.value]; if (!p || (form.elements.ownColors && form.elements.ownColors.checked)) return;
    ['accent', 'accent2', 'soft'].forEach((k, i) => { const el = form.elements[`color${i + 1}`]; if (el) el.value = `#${p[k]}`; });
  });
}
