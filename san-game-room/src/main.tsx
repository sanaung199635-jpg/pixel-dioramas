import { createRoot } from 'react-dom/client'
import { App } from './App'
import { openProfile, loadShots } from './core/db'
import { startHub } from './input/hub'
import { startHost } from './games/host'
import { startNav } from './system/nav'
import { unlock } from './core/audio'
import { startBridge } from './link/bridge'

startHub(); startHost(); startNav()
addEventListener('pointerdown', unlock, { capture: true }); addEventListener('keydown', unlock, { capture: true })
await openProfile()
void loadShots()
startBridge()
createRoot(document.getElementById('root')!).render(<App />)
