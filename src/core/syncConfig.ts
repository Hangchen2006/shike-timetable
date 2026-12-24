import { isNativeApp } from '../platform/runtime'
import { normalizeUrl } from './serverUrl'

const configured = import.meta.env.VITE_SYNC_SERVER_URL?.trim()
export const defaultCloudUrl = configured ? normalizeUrl(configured) : ''
export const hasCloudDefault = Boolean(defaultCloudUrl)
export const resolvedDefaultUrl = () => defaultCloudUrl || (isNativeApp() ? '' : location.origin)
export const isCustomServer = (url: string) => Boolean(url && url !== resolvedDefaultUrl())
