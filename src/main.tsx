import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import './index.css'
import '@fontsource-variable/nunito'
import './koko.css'
import App from './App.tsx'
import { connectKoko, inKoko } from './lib/koko'
import { syncColorScheme } from './lib/theme'

syncColorScheme()
if (inKoko()) await connectKoko()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
