<script setup>
// Isian PPh / WHT satu baris invoice Request to Pay (ditampilkan di dialog "Data Pajak").
// Mengubah objek `inv` secara langsung (reaktif milik form induk).
// Foto NPWP / KTP: disimpan sebagai lampiran (privat) + dibaca OCR di perangkat untuk mengisi Tax ID.
// Hasil OCR hanya saran — pengaju tetap bisa mengetik / memperbaiki nomornya.
import { ref } from 'vue'
import { useApp } from '../stores/app'
import { useI18n } from '../lib/i18n'
import { TAX_TYPES, setTaxType, invoiceCalc, MAX_FILE_MB } from '../lib/rtp'
import { fileToResizedBlob } from '../lib/util'
import SearchSelect from './SearchSelect.vue'

const props = defineProps({
  inv: { type: Object, required: true },
  coAbbr: { type: String, default: '' },
  money: { type: Function, required: true },
  requiresTax: { type: Boolean, default: false }
})
const app = useApp()
const { t } = useI18n()
const camInput = ref(null)
const pickInput = ref(null)

const fileLabel = () => props.inv._taxFileName || (props.inv.tax_id_file ? props.inv.tax_id_file.split('/').pop() : '')

async function onPhoto(ev) {
  const inv = props.inv
  const f = ev.target.files && ev.target.files[0]
  ev.target.value = ''
  if (!f) return
  if (f.size > MAX_FILE_MB * 1024 * 1024) return app.notify(t('rtp.fileTooBig', { mb: MAX_FILE_MB }), 'error')
  try {
    inv._taxFile = await fileToResizedBlob(f, 2000, 0.85)
  } catch {
    inv._taxFile = f
  }
  inv._taxFileName = 'npwp-ktp.jpg'
  inv._scanOther = []
  inv._scanBusy = true
  inv._scan = t('rtp.scanLoading')
  try {
    const { readTaxIdFromPhoto } = await import('../lib/ocr')
    const r = await readTaxIdFromPhoto(f, (m) => {
      if (m.status === 'recognizing text') inv._scan = t('rtp.scanning', { pct: Math.round((m.progress || 0) * 100) })
    })
    if (r.value) {
      inv.tax_id = r.value
      inv._scan = t('rtp.scanFound', { kind: r.kind, value: r.value })
      inv._scanOther = (r.candidates || []).filter((c) => c !== r.value.replace(/\D/g, ''))
    } else {
      inv._scan = t('rtp.scanNone')
    }
  } catch (e) {
    inv._scan = t('rtp.scanNone')
    console.warn('OCR', e)
  } finally {
    inv._scanBusy = false
  }
}
</script>

<template>
  <div class="field">
    <label>{{ t('rtp.serviceType') }} <span v-if="!requiresTax" class="muted">({{ t('common.optional') }})</span></label>
    <input v-model="inv.service_type" :placeholder="t('rtp.serviceTypePh')" />
  </div>
  <div class="field">
    <label>{{ t('rtp.taxType') }}</label>
    <SearchSelect :model-value="inv.tax_type" :options="TAX_TYPES" :placeholder="t('rtp.taxType')" @update:model-value="(v) => setTaxType(inv, v)" />
    <div class="tiny muted" style="margin-top: 4px">{{ t('rtp.taxTypeHint') }}</div>
  </div>
  <div class="field">
    <label>{{ t('rtp.taxId') }}</label>
    <input v-model="inv.tax_id" inputmode="numeric" autocomplete="off" />
    <div class="row" style="gap: 8px; flex-wrap: wrap; margin-top: 6px">
      <span v-if="fileLabel()" class="file-chip"><Icon name="receipt" /> {{ fileLabel() }}</span>
      <button type="button" class="btn sm" :disabled="inv._scanBusy" @click="camInput && camInput.click()">
        <Icon :name="inv._scanBusy ? 'loading' : 'camera'" :spin="inv._scanBusy" /> {{ t('rtp.scanTaxId') }}
      </button>
      <button type="button" class="btn sm" :disabled="inv._scanBusy" :aria-label="t('rtp.pickFile')" @click="pickInput && pickInput.click()"><Icon name="gallery" /></button>
    </div>
    <input ref="camInput" type="file" accept="image/*" capture="environment" hidden @change="onPhoto" />
    <input ref="pickInput" type="file" accept="image/*" hidden @change="onPhoto" />
    <div class="tiny muted" style="margin-top: 4px">{{ inv._scan || t('rtp.taxIdHint') }}</div>
    <div v-if="inv._scanOther && inv._scanOther.length" class="row tiny" style="gap: 6px; flex-wrap: wrap; margin-top: 4px">
      <span class="muted">{{ t('rtp.scanOther') }}</span>
      <button v-for="c in inv._scanOther" :key="c" type="button" class="btn sm" @click="inv.tax_id = c">{{ c }}</button>
    </div>
  </div>
  <div class="field">
    <label>{{ t('rtp.taxRate') }}</label>
    <input v-model.number="inv.tax_rate" type="number" inputmode="decimal" min="0" max="100" step="any" placeholder="2" />
  </div>
  <div class="field">
    <label>{{ t('rtp.taxBorne') }}</label>
    <div class="seg">
      <button type="button" :class="{ active: inv.tax_borne_by !== 'Perusahaan' }" @click="inv.tax_borne_by = 'Vendor'">{{ t('rtp.borneVendor') }}</button>
      <button type="button" :class="{ active: inv.tax_borne_by === 'Perusahaan' }" @click="inv.tax_borne_by = 'Perusahaan'">{{ coAbbr }}</button>
    </div>
    <div class="tiny muted" style="margin-top: 4px">
      <template v-if="!(Number(inv.amount) > 0)">{{ inv.tax_borne_by === 'Perusahaan' ? t('rtp.borneCompanyInfo', { co: coAbbr }) : t('rtp.borneVendorInfo') }}</template>
      <template v-else>{{ inv.tax_borne_by === 'Perusahaan'
        ? t('rtp.borneCompanyHint', { net: money(invoiceCalc(inv).net), pph: money(invoiceCalc(inv).pph), co: coAbbr })
        : t('rtp.borneVendorHint', { net: money(invoiceCalc(inv).net) }) }}</template>
    </div>
  </div>
</template>

<style scoped>
.file-chip {
  display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 6px 10px; border-radius: 10px;
  background: var(--brand-soft); font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
</style>
