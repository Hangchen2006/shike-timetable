import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// 只提供中文字符映射；Identity-H/V 由 PDF.js 内置。Worker 用 .js 兼容 Android WebView。
function pdfAssets(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  const assets = new Map([['pdf.worker.js', join(root, 'legacy/build/pdf.worker.min.mjs')]])
  for (const name of readdirSync(join(root, 'cmaps'))) {
    if (/^(Adobe-(GB1|CNS1)-|GB|CNS|Uni(GB|CNS)|B5|ETen|HK).*\.bcmap$/.test(name))
      assets.set('cmaps/' + name, join(root, 'cmaps', name))
  }
  return {
    name: 'local-pdf-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = assets.get(req.url?.split('?')[0].slice(1) ?? '')
        if (!file) return next()
        res.setHeader(
          'Content-Type',
          file.endsWith('.bcmap') ? 'application/octet-stream' : 'text/javascript',
        )
        res.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const [fileName, file] of assets)
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) })
    },
  }
}

export default defineConfig({
  plugins: [react(), pdfAssets()],
  test: { environment: 'jsdom' },
  build: { target: 'es2020', chunkSizeWarningLimit: 700 },
})
