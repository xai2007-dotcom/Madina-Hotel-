import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/yatra-one/latin-400.css'
import '@fontsource/yatra-one/devanagari-400.css'
import '@fontsource/mukta/400.css'
import '@fontsource/mukta/600.css'
import '@fontsource/mukta/700.css'
import './styles.css'
import { App } from './App'
import { setupInstall } from './lib/install'

setupInstall()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
