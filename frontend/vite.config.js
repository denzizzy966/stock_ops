import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { copyFileSync, createReadStream, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Mesin OCR (tesseract.js) disajikan dari aplikasi sendiri di <base>/ocr/ — tanpa CDN, sehingga
// foto KTP/NPWP tidak pernah memicu unduhan dari pihak luar. Lihat src/lib/ocr.js.
const OCR_FILES = {
  'worker.min.js': 'node_modules/tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'eng.traineddata.gz': 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
}
function ocrAssets() {
  let outDir = 'dist'
  let root = process.cwd()
  return {
    name: 'stock-ops-ocr-assets',
    configResolved(cfg) {
      root = cfg.root
      outDir = resolve(cfg.root, cfg.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /\/ocr\/([^/?]+)/.exec(req.url || '')
        const src = m && OCR_FILES[m[1]] && join(root, OCR_FILES[m[1]])
        if (!src || !existsSync(src)) return next()
        res.setHeader('Content-Type', m[1].endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
        createReadStream(src).pipe(res)
      })
    },
    writeBundle() {
      const dir = join(outDir, 'ocr')
      mkdirSync(dir, { recursive: true })
      for (const [name, src] of Object.entries(OCR_FILES)) copyFileSync(join(root, src), join(dir, name))
    }
  }
}

// vite-plugin-pwa (workbox-build) butuh Node 20+. Di Node <20 dimatikan otomatis.
const nodeMajor = Number(process.versions.node.split('.')[0])

// Build untuk disajikan bench: set STOCKOPS_OUTDIR ke apps/stock_ops/stock_ops/public/stock_ops.
const frappeOut = process.env.STOCKOPS_OUTDIR || ''
const isFrappeBuild = !!frappeOut
// Build untuk Capacitor (Android): set CAP=1.
const isCapBuild = !!process.env.CAP
// SW PWA dimatikan di Node<20, pada build bench (scope SW sub-path), dan pada build native (tak perlu di WebView).
const pwaDisabled = nodeMajor < 20 || isFrappeBuild || isCapBuild

export default defineConfig(({ mode }) => {
  // loadEnv tanpa prefix '' => baca SEMUA var (termasuk non-VITE seperti FRAPPE_*).
  // Var non-VITE TIDAK diekspos ke kode klien — hanya tersedia di sini (Node).
  const env = loadEnv(mode, process.cwd(), '')
  // Node tidak me-resolve hostname *.localhost → konek via 127.0.0.1, tapi kirim
  // Host header asli (mis. erp.localhost:8000) supaya Frappe memilih site yang tepat.
  const url = new URL(env.FRAPPE_URL || 'http://erp.localhost:8000')
  const siteHost = url.host
  const target = `${url.protocol}//127.0.0.1:${url.port || (url.protocol === 'https:' ? 443 : 80)}`
  const authToken =
    env.FRAPPE_API_KEY && env.FRAPPE_API_SECRET
      ? `token ${env.FRAPPE_API_KEY}:${env.FRAPPE_API_SECRET}`
      : ''

  // Suntik Host + Authorization di sisi server (token tak pernah ke browser).
  const makeProxy = (server) => {
    server.on('proxyReq', (proxyReq) => {
      proxyReq.setHeader('Host', siteHost)
      if (authToken) proxyReq.setHeader('Authorization', authToken)
    })
  }
  const proxy = {}
  for (const path of ['/api', '/files', '/private', '/assets']) {
    proxy[path] = { target, changeOrigin: false, secure: false, configure: makeProxy }
  }

  return {
    base: isFrappeBuild ? '/assets/stock_ops/stock_ops/' : '/',
    build: isFrappeBuild ? { outDir: frappeOut, emptyOutDir: true, target: 'es2018' } : {},
    plugins: [
      vue(),
      ocrAssets(),
      VitePWA({
        disable: pwaDisabled,
        registerType: 'autoUpdate',
        manifest: {
          name: 'Stock Ops',
          short_name: 'StockOps',
          description: 'Material Request & Stock Entry (mobile)',
          theme_color: '#8a6f4e',
          background_color: '#181410',
          display: 'standalone',
          orientation: 'portrait',
          icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
        },
        // Berkas OCR besar (± 4 MB) tidak di-precache; dimuat saat fitur Pindai dipakai.
        workbox: { navigateFallback: 'index.html', globIgnores: ['ocr/**'] }
      })
    ],
    server: { port: 5173, proxy },
    preview: { port: 5173, proxy }
  }
})
