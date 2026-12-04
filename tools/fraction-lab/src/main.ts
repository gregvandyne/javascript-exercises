import { mount } from 'svelte'
// The look: app.css (Oomba's classroom style; the font is the site's own copy).
import './app.css'
import Root from './Root.svelte'
import { currentLang, setLang } from './lib/i18n'

// Light or dark as the site is set (BRB.theme: 'light', 'dark', or '' to follow the device).
try {
  const theme = (window as unknown as { BRB?: { theme?: string } }).BRB?.theme
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
} catch {
  /* the device's setting */
}

// The player's site language (BRB.user.lang) and its direction (BRB.user.dir: Arabic and Hebrew read right to left).
try {
  const user = (window as unknown as { BRB?: { user?: { lang?: string; dir?: string } } }).BRB?.user
  setLang(user?.lang)
  document.documentElement.lang = currentLang()
  document.documentElement.dir = user?.dir === 'rtl' ? 'rtl' : 'ltr'
} catch {
  setLang('en')
}

const app = mount(Root, { target: document.getElementById('app')! })

export default app
