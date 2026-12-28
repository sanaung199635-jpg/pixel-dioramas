import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/base.css'
import './styles/hud.css'
import './styles/os.css'
import './styles/apps.css'
import App from './App'

document.getElementById('preload')?.remove()
createRoot(document.getElementById('root')!).render(<App />)
