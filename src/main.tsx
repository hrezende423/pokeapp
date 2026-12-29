import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// New design system (design-system/dist/tokens.css). BEFORE design-tokens.css on
// purpose: the two share --font-weight-{regular,medium,bold} (medium is 500 here,
// 600 in the app), and the later file wins, so nothing existing moves.
import '../design-system/dist/tokens.css'
// After index.css on purpose: the design system's tokens are the app-wide values,
// and the two files share the name --accent. See src/design-tokens.css.
import './design-tokens.css'
// Inter, the text face (owner, 2026-12-22): 400 and 500 only, self-hosted,
// font-display: swap. Latin-ext for the romaji names' macrons.
import '@fontsource/inter/latin-ext-400.css'
import '@fontsource/inter/latin-ext-500.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import './theme.ts'
import './pwa.ts'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
