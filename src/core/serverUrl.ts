// Node 24 的打包脚本和浏览器共享同一套根地址校验。
export function normalizeUrl(input: string) {
  const raw = input.trim()
  if (/^https?:\/\/[^/?#\\\s@%]+\/*$/i.test(raw) && !/:\/*$/.test(raw)) {
    try {
      const url = new URL(raw)
      const validHost =
        url.hostname.startsWith('[') ||
        (url.hostname.length <= 253 &&
          url.hostname.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))
      if (validHost && url.port !== '0') return url.origin
    } catch {
      /* invalid port or host */
    }
  }
  throw new Error('请填写有效的同步服务器根地址，如 https://sync.example.com')
}
