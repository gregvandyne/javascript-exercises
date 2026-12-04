// A page in a Hub window (server/services/hr-embed.js: a lesson as the class's teachers see it, a Figures page): a link
// to another page opens in a new tab, so the Hub stays where it is and the window never shows a page that may not be
// framed. A link within the page (#...) and the page's own buttons work as usual.
document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download')) return;
  let u; try { u = new URL(a.getAttribute('href'), location.href); } catch { return; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
  if (u.origin === location.origin && u.pathname === location.pathname && u.search === location.search) return;
  e.preventDefault();
  window.open(u.href, '_blank', 'noopener');
});
