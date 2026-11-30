import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { PrefsProvider } from '../shared/PrefsProvider'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrefsProvider>
      <App />
    </PrefsProvider>
  </StrictMode>
)

// the screens open from the device's own copy when the internet drops (public/sw.js); not in development
if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}) })
}
