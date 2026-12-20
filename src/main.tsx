import { createRoot } from 'react-dom/client'
import App from './App'
import { watchInstall } from './platform/installPrompt'
import { isNativeApp, registerOfflineCache } from './platform/runtime'
import './styles/main.css'

if (!isNativeApp()) watchInstall()
createRoot(document.getElementById('root')!).render(<App />)
void registerOfflineCache(import.meta.env.PROD)
