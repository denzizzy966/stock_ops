// OCR nomor NPWP / NIK dari foto KTP atau kartu NPWP — berjalan DI PERANGKAT (tesseract.js, WebAssembly).
// Foto tidak dikirim ke layanan OCR luar: data pribadi KTP tetap di HP sampai pengaju menyimpan pengajuan.
// Mesin OCR (± 7 MB) dimuat saat tombol Pindai pertama kali dipakai, lalu data bahasanya di-cache browser.
// Berkas mesin disalin dari node_modules saat build (vite.config.js → plugin ocrAssets) ke <base>/ocr/.

let workerPromise = null

function assetUrl(name) {
  return new URL(`${import.meta.env.BASE_URL}ocr/${name}`, window.location.href).href
}

async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js')
      return createWorker('eng', 1, {
        workerPath: assetUrl('worker.min.js'),
        corePath: assetUrl(''),
        langPath: assetUrl(''),
        gzip: true,
        workerBlobURL: false,
        logger: (m) => onProgress && onProgress(m)
      })
    })().catch((e) => {
      workerPromise = null
      throw e
    })
  }
  return workerPromise
}

// Foto → kanvas abu-abu, kontras dinaikkan, lebar ± 1600 px (latar KTP biru/bermotif mengganggu OCR).
async function prepare(file) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(2, 1600 / bmp.width)
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close && bmp.close()
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    const v = Math.max(0, Math.min(255, (g - 128) * 1.6 + 128))
    d[i] = d[i + 1] = d[i + 2] = v
  }
  ctx.putImageData(img, 0, 0)
  return cv
}

// Huruf yang sering tertukar dengan angka pada hasil OCR.
const LOOKALIKE = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', i: '1', '|': '1', L: '1', '!': '1', Z: '2', z: '2', S: '5', s: '5', B: '8', G: '6', b: '6', T: '7', '?': '7', g: '9', q: '9' }
const CH = '0-9OoDQIil|L!ZzSsBGbT?gq'
const SEG = new RegExp(`[${CH}][${CH}.\\-\\s]{13,}[${CH}]`, 'g')

export function formatNpwp15(d) {
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}.${d.slice(8, 9)}-${d.slice(9, 12)}.${d.slice(12, 15)}`
}

/**
 * Cari nomor NIK (16 digit) / NPWP (15 digit lama atau 16 digit baru) di teks OCR.
 * Kembali { value, kind: 'NIK' | 'NPWP', candidates } atau null bila tidak ada yang meyakinkan.
 * Skor: baris berlabel "NIK"/"NPWP" (atau tepat di bawahnya) > panjang 16 dengan kode provinsi wajar > 15 digit.
 */
export function extractTaxId(text) {
  const lines = String(text || '').split(/\r?\n/)
  const found = []
  lines.forEach((line, i) => {
    const prev = lines[i - 1] || ''
    for (const seg of line.match(SEG) || []) {
      const real = (seg.match(/\d/g) || []).length
      const digits = [...seg].map((c) => (/\d/.test(c) ? c : LOOKALIKE[c] || '')).join('')
      // Sebagian besar huruf → itu kata (mis. nama kota), bukan nomor.
      if (real < digits.length * 0.6 || (digits.length !== 15 && digits.length !== 16)) continue
      const npwpLabel = /NPWP/i.test(line) || /NPWP/i.test(prev)
      const nikLabel = /N[I1l]K/i.test(line) || /N[I1l]K/i.test(prev)
      const prov = Number(digits.slice(0, 2))
      let score = 0
      if (nikLabel || npwpLabel) score += 3
      if (digits.length === 16 && prov >= 11 && prov <= 94) score += 1
      if (/\d{2}\.\d{3}\.\d{3}\.\d[.-]\d{3}\.\d{3}/.test(seg)) score += 2 // format NPWP lama tercetak
      score += real / digits.length // makin sedikit huruf tebakan makin yakin
      found.push({ value: digits, kind: npwpLabel || digits.length === 15 ? 'NPWP' : 'NIK', score })
    }
  })
  if (!found.length) return null
  found.sort((a, b) => b.score - a.score)
  const best = found[0]
  return {
    value: best.value.length === 15 ? formatNpwp15(best.value) : best.value,
    kind: best.kind,
    candidates: [...new Set(found.map((f) => f.value))]
  }
}

/** Baca foto (File/Blob) → { value, kind, candidates, text } atau { value: null, text }. */
export async function readTaxIdFromPhoto(file, onProgress) {
  const worker = await getWorker(onProgress)
  const canvas = await prepare(file)
  const { data } = await worker.recognize(canvas)
  const hit = extractTaxId(data.text)
  return hit ? { ...hit, text: data.text } : { value: null, text: data.text }
}
