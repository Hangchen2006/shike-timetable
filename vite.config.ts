import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { type Plugin, loadEnv } from 'vite'
import { normalizeUrl } from './src/core/serverUrl'

// 只提供中文字符映射；Identity-H/V 由 PDF.js 内置。Worker 用 .js 兼容 Android WebView。
function pdfAssets(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  const assets = new Map([['pdf.worker.js', join(root, 'legacy/build/pdf.worker.min.mjs')]])
  for (const name of readdirSync(join(root, 'cmaps'))) {
    if (/^(Adobe-(GB1|CNS1)-|GB|CNS|Uni(GB|CNS)|B5|ETen|HK).*\.bcmap$/.test(name))
      assets.set('cmaps/' + name, join(root, 'cmaps', name))
  }
  return localAssets('local-pdf-assets', assets)
}

function ocrAssets(): Plugin {
  // 独立通用 LSTM 核心在 SIMD 与非 SIMD 平台均可运行，避免打包三套重复 WASM。
  const resolve = createRequire(import.meta.url).resolve
  return localAssets(
    'local-ocr-assets',
    new Map([
      ['ocr/worker.min.js', resolve('tesseract.js/dist/worker.min.js')],
      ['ocr/tesseract-core-lstm.js', resolve('tesseract.js-core/tesseract-core-lstm.js')],
      ['ocr/tesseract-core-lstm.wasm', resolve('tesseract.js-core/tesseract-core-lstm.wasm')],
      ['ocr/eng.traineddata.gz', resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')],
    ]),
  )
}

function localAssets(name: string, assets: Map<string, string>): Plugin {
  return {
    name,
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = assets.get(req.url?.split('?')[0].slice(1) ?? '')
        if (!file) return next()
        res.setHeader(
          'Content-Type',
          file.endsWith('.wasm')
            ? 'application/wasm'
            : /\.(bcmap|gz)$/.test(file)
              ? 'application/octet-stream'
              : 'text/javascript',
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

export default defineConfig(({ mode }) => {
  const configured = loadEnv(mode, process.cwd(), 'VITE_').VITE_SYNC_SERVER_URL?.trim()
  if (configured) normalizeUrl(configured)
  return {
    plugins: [react(), pdfAssets(), ocrAssets()],
    server: { proxy: { '/api': 'http://127.0.0.1:4173' } },
    test: { environment: 'jsdom' },
    build: { target: 'es2020', chunkSizeWarningLimit: 700 },
  }
})
