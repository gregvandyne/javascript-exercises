// The quiet games (the classroom noise meters: services/mic-games.js MIC_GAMES) for a class's aide and a sub with the
// class's link (docs/decisions.md "Hub: the quiet games on my screen (1 Dec 2026)"; the owner, 2 Dec 2026: "Aides and
// subs should also be able to"). Their pages have no Activities drawer, so a Quiet games button opens a short list (this
// template, drawn by public/js/quiet-games.js) whose games open in the page's game layer (public/js/homeroom-player.js),
// their own play page, which listens after a tap there and nowhere else (its game frame keeps microphone=()).
import { html } from './html.js';
import { ico } from './icon.js';
import * as games from '../services/games.js';
import { MIC_GAMES, micGame } from '../services/mic-games.js';
import { slugHidden } from '../services/game-focus.js';

import { filterAsync } from '../db/each.js';

/** The quiet games that open now: [{ slug, title, icon }]. */
export async function quietGames(locale = 'en') {
  return (await filterAsync(
    await Promise.all([...MIC_GAMES].map(async slug => await games.getGameBySlug(slug))),
    async g => g && (await micGame(g)) && !slugHidden(g.slug)
  ))
    .map(g => ({ slug: g.slug, title: games.localizeGame(g, locale).title, icon: g.icon || '🤫' }));
}
/** The bar's button and its list's template (nothing when none opens). */
export function quietButton(t, list) {
  if (!list.length) return '';
  return html`<button type="button" class="btn hr-chunk hr-quietbtn" data-quietopen aria-haspopup="dialog">${ico('🤫', { size: 18 })}<span class="hr-subt"> ${t('homeroom.catalog.quiet')}</span></button>
    <template id="hr-quiettpl" data-title="${t('homeroom.catalog.quiet')}" data-back="${t('homeroom.quiet.back')}"><p class="small muted">${t('homeroom.quiet.lead')}</p><ul class="plain hr-quietlist">${list.map(q => html`<li><button type="button" class="btn hr-chunk hr-quietitem" data-hrquiet="${q.slug}" data-icon="${q.icon}">${ico(q.icon, { size: 22 })} <span class="hr-itemt" dir="auto">${q.title}</span> <span class="small muted">${ico('📺', { size: 14 })} ${t('homeroom.catalog.quietTag')}</span></button></li>`)}</ul></template>`;
}
