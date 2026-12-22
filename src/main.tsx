import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// The assistant was removed. Delete API keys that earlier versions stored in this browser.
try {
  localStorage.removeItem('chemlab-ai-config')
  sessionStorage.removeItem('chemlab-ai-config')
} catch {
  /* storage blocked, then nothing was stored either */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
