import { mount } from 'svelte'
// The look: app.css (Oomba's classroom style; the font is the site's own copy).
import './app.css'
import Root from './Root.svelte'

// Light or dark as the site is set (BRB.theme: 'light', 'dark', or '' to follow the device).
try {
  const theme = (window as unknown as { BRB?: { theme?: string } }).BRB?.theme
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
} catch {
  /* the device's setting */
}

const app = mount(Root, { target: document.getElementById('app')! })

export default app
