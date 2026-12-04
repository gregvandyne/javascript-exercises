// The brand for slides on the settings pages (services/brands.js; docs/decisions.md "Deck themes and brands (4 Dec
// 2026)"): a teacher's own (/me/settings, "Slides brand") and a school's (the school's Settings tab, its school admins).
// Each says which brand applies ("Using your school's brand", "Using your own brand", else Oomba's look), and the
// teacher's offers "Start from my school's brand" (a copy to change from there) and "Use my school's brand" (clears
// their own). The form: a preset, up to three colours of its own, a font from the safe list and a logo; public/js/brand.js
// turns the logo into a PNG (at most 512 pixels) before it is sent, and redraws the small preview as the form changes.
import { html, raw } from './html.js';
import { ico } from './icon.js';
import { PRESETS, PRESET_IDS, SAFE_FONTS, themeFor, cssFont } from '../services/deck-theme.js';
import { LOGO_MAX_SIDE } from '../services/brands.js';

const selected = v => (v ? raw('selected') : '');
const checked = v => (v ? raw('checked') : '');
const logoUrl = key => `/${key}`;

/** The small slide that shows a theme: its ground, a title in its heading font, a line of body text, its accent. */
function preview(t, theme, logo) {
  return html`<div class="brand-preview" aria-hidden="true" style="background:#${theme.bg};color:#${theme.text.body};border-color:#${theme.line}">
    <span class="bp-band" style="background:#${theme.shape.accent}"></span>
    ${logo ? html`<img class="bp-logo" src="${logoUrl(logo)}" alt="">` : ''}
    <span class="bp-title" style="font-family:${cssFont(theme.fonts.heading)};color:#${theme.text.title}">${t('brands.previewTitle')}</span>
    <span class="bp-body" style="font-family:${cssFont(theme.fonts.body)}">${t('brands.previewBody')}</span>
    <span class="bp-word" style="font-family:${cssFont(theme.fonts.body)};color:#${theme.text.kicker}">${t('brands.previewWord')}</span>
  </div>`;
}

/** The brand form (a teacher's own or a school's). api: where it posts; brand: the brand it starts from (or null). */
function brandForm(t, { api, brand, id }) {
  const b = brand || null, preset = b ? b.preset : 'oomba', p = PRESETS[preset];
  const own = !!(b && b.colors && b.colors.length);
  const col = i => (b && b.colors[i]) || `#${[p.accent, p.accent2, p.soft][i]}`;
  const presets = Object.fromEntries(PRESET_IDS.map(k => [k, { accent: PRESETS[k].accent, accent2: PRESETS[k].accent2, soft: PRESETS[k].soft, bg: PRESETS[k].bg, ink: PRESETS[k].ink, heading: PRESETS[k].heading, body: PRESETS[k].body }]));
  return html`<form class="stack settingsform brand-form" data-api="${api}" data-reload data-toast="${t('brands.saved')}" data-presets="${JSON.stringify(presets)}" novalidate>
    ${preview(t, themeFor(b), b && b.logo)}
    <div class="field"><label for="${id}-preset">${t('brands.preset')}</label>
      <select class="input" id="${id}-preset" name="preset">${PRESET_IDS.map(k => html`<option value="${k}" ${selected(k === preset)}>${PRESETS[k].name}</option>`)}</select>
      <span class="hint">${t('brands.presetHint')}</span></div>
    <fieldset class="field brand-colors"><legend>${t('brands.colors')}</legend>
      <label class="check"><input type="checkbox" name="ownColors" value="1" ${checked(own)}> ${t('brands.ownColors')}</label>
      <div class="brand-swatches">${[0, 1, 2].map(i => html`<label class="brand-swatch"><input type="color" name="color${i + 1}" value="${col(i)}"> ${t(`brands.color${i + 1}`)}</label>`)}</div>
      <span class="hint">${t('brands.colorsHint')}</span></fieldset>
    <div class="field"><label for="${id}-font">${t('brands.font')}</label>
      <select class="input" id="${id}-font" name="font"><option value="">${t('brands.presetFont')}</option>${SAFE_FONTS.map(f => html`<option value="${f}" ${selected(b && b.font === f)} style="font-family:${cssFont(f)}">${f}</option>`)}</select></div>
    <div class="field"><label for="${id}-logoFile">${t('brands.logo')}</label>
      ${b && b.logo ? html`<p class="brand-logo-now"><img src="${logoUrl(b.logo)}" alt="${t('brands.logoNow')}"> <label class="check"><input type="checkbox" name="removeLogo" value="1"> ${t('brands.removeLogo')}</label></p>` : ''}
      <input class="input" id="${id}-logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" data-brand-logo aria-describedby="${id}-logoFile-hint">
      <input type="hidden" name="logoPng" value="">
      <span class="hint" id="${id}-logoFile-hint">${t('brands.logoHint', { max: LOGO_MAX_SIDE })}</span><span class="err" id="${id}-logoFile-err" aria-live="polite"></span></div>
    <p class="err form-err" aria-live="polite"></p>
    <div class="savebar"><button class="btn btn-primary" type="submit">${t('brands.save')}</button></div>
  </form>`;
}

/**
 * A teacher's "Slides brand" section on /me/settings. b: services/brands.js brandFor(user) (which applies now), with
 * schoolBrand (their school's brand, or null). '' for anyone who is not a teacher.
 */
export function teacherBrandPanel(req, b) {
  const t = req.t;
  if (!b) return '';
  const status = b.source === 'own' ? t('brands.usingOwn') : b.source === 'school' ? t('brands.usingSchool', { school: b.school.name }) : t('brands.usingOomba');
  return html`<section class="panel" id="brand" aria-labelledby="brand-h"><h2 id="brand-h"><span aria-hidden="true">🎨</span> ${t('brands.heading')}</h2>
    <p class="muted">${t('brands.text')}</p>
    <p class="brand-status" id="brand-status"><b>${status}</b></p>
    <div class="row brand-actions">
      ${b.source !== 'own' && b.schoolBrand ? html`<form data-api="/api/me/brand/from-school" data-reload data-toast="${t('brands.copied')}"><button class="btn" type="submit">${t('brands.startFromSchool')}</button></form>` : ''}
      ${b.source === 'own' && b.school ? html`<form data-api="/api/me/brand/use-school" data-reload data-confirm="${b.schoolBrand ? t('brands.useSchoolConfirm') : t('brands.useOombaConfirm')}" data-toast="${t('brands.cleared')}"><button class="btn" type="submit">${b.schoolBrand ? t('brands.useSchool') : t('brands.useOomba')}</button></form>` : ''}
      ${b.source === 'own' && !b.school ? html`<form data-api="/api/me/brand/use-school" data-reload data-confirm="${t('brands.useOombaConfirm')}" data-toast="${t('brands.cleared')}"><button class="btn" type="submit">${t('brands.useOomba')}</button></form>` : ''}
    </div>
    <details class="brand-edit" ${b.source === 'own' ? raw('open') : ''}><summary class="btn">${ico('✏️', { size: 18 })} ${b.source === 'own' ? t('brands.change') : t('brands.make')}</summary>
      ${brandForm(t, { api: '/api/me/brand', brand: b.source === 'own' ? b.brand : null, id: 'tb' })}
    </details>
  </section>`;
}

/** A school's "Slides brand" section on its Settings tab, for whoever manages the school. brand: its brand or null. */
export function schoolBrandPanel(req, s, brand) {
  const t = req.t;
  return html`<section class="panel" id="school-brand" aria-labelledby="sb-h">
    <h3 class="setgroup-h" id="sb-h">${ico('🎨', { size: 22 })} ${t('brands.schoolHeading')}</h3>
    <p class="small muted">${t('brands.schoolText')}</p>
    <p class="brand-status"><b>${brand ? t('brands.schoolHas') : t('brands.schoolNone')}</b></p>
    ${brandForm(t, { api: `/api/schools/${s.id}/brand`, brand, id: 'sb' })}
    ${brand ? html`<form data-api="/api/schools/${s.id}/brand/remove" data-reload data-confirm="${t('brands.schoolRemoveConfirm')}" data-toast="${t('brands.cleared')}"><button class="btn btn-danger" type="submit">${t('brands.schoolRemove')}</button></form>` : ''}
  </section>`;
}
