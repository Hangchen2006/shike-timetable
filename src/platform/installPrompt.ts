import { useSyncExternalStore } from 'react'
import { platformKind } from './runtime'

interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let pending: InstallEvent | undefined
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((fn) => fn())
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    pending = event as InstallEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    pending = undefined
    notify()
  })
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', notify)
}

function installState() {
  if (platformKind() !== 'browser') return 'standalone'
  if (installed) return 'installed'
  if (pending) return 'ready'
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent))
    return 'safari'
  return 'browser'
}

export function useInstallState() {
  return useSyncExternalStore(subscribe, installState)
}

export async function install() {
  const event = pending
  if (!event) return
  pending = undefined
  notify()
  await event.prompt()
  return (await event.userChoice).outcome
}
