// A page opened in a Hub window (docs/plans/hub-teacher-area.md 2.4; docs/decisions.md "Hub: lessons, worksheets and
// Manipulatives in windows (4 Dec 2026)"). Asked for with ?in=hr from a frame (Sec-Fetch-Dest: iframe) by someone the
// caller has already let in (the class's teachers, a worksheet's owner), it is served without the site's menu, footer,
// banners and Oomba chat (req.hrEmbed: views/layout.js) and may be framed by this site only (frame-ancestors 'self'), as
// the play page's and the Manipulatives page's ?in=hr. Every other request is exactly as before.

/** Is this request a page for a Hub window? */
export const wantsHrFrame = req => req.query.in === 'hr' && req.headers['sec-fetch-dest'] === 'iframe';

/** Serve this page for a Hub window when it asked to be (call only once the user may see the page). -> true if so. */
export function hrFrame(req, res) {
  if (!wantsHrFrame(req)) return false;
  req.hrEmbed = true; req.hrWin = true;   // (req.hrWin: its links to other pages open in a new tab, views/layout.js)
  res.set('Content-Security-Policy', String(res.get('Content-Security-Policy') || '').replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
  res.removeHeader('X-Frame-Options');
  return true;
}
