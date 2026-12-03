// The quiet games' list for a class's aide (the Hub) and a sub (the sub page): their Quiet games button opens it, from the
// page's own template (server/views/quiet-games.js); a tap on a game is the page's (it opens in the page's game layer).
import { sheet } from '/js/app.js';

export function wireQuietGames() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-quietopen]'); if (!b) return;
    const tpl = document.getElementById('hr-quiettpl'); if (!tpl) return;
    e.preventDefault();
    sheet({ title: `🤫 ${tpl.dataset.title || ''}`, content: `<div class="hr-quietsheet">${tpl.innerHTML}</div>` });
  });
}
