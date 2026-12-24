import { Capacitor } from '@capacitor/core'

export function isNativeApp() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export function isStandaloneMode() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function platformKind() {
  return isNativeApp() ? 'android-app' : isStandaloneMode() ? 'standalone-web' : 'browser'
}

export function registerOfflineCache(production: boolean) {
  if (isNativeApp() || !production || !window.isSecureContext || !('serviceWorker' in navigator)) return
  return navigator.serviceWorker.register('/sw.js').catch(() => {
    window.dispatchEvent(new Event('offline-unavailable'))
  })
}

export async function networkAddresses(): Promise<string[]> {
  if (isNativeApp() || navigator.onLine === false) return []
  try {
    const response = await fetch('/api/network-info')
    const data = response.ok && (await response.json())
    return Array.isArray(data?.urls) ? data.urls : []
  } catch {
    return []
  }
}
