// Helper Request to Pay: format uang per mata uang company, label & warna status Workflow.
export function fmtMoney(v, currency = 'IDR', locale = 'id') {
  const n = Number(v) || 0
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'id-ID', {
      style: 'currency',
      currency: currency || 'IDR',
      maximumFractionDigits: 2
    }).format(n)
  } catch {
    return `${currency || ''} ${n.toLocaleString()}`
  }
}

// Workflow state → kunci i18n (rtp.state.*) + gaya badge
export const RTP_STATES = {
  Draft: { key: 'draft', cls: 'rs-draft' },
  'Pending Tax Review': { key: 'tax', cls: 'rs-pending' },
  'Pending FAT Approval': { key: 'fat', cls: 'rs-pending' },
  'Pending HOD Approval': { key: 'hod', cls: 'rs-pending' },
  'Pending Global Approval': { key: 'global', cls: 'rs-pending' },
  Approved: { key: 'approved', cls: 'rs-approved' },
  Paid: { key: 'paid', cls: 'rs-paid' },
  Rejected: { key: 'rejected', cls: 'rs-rejected' }
}
export const stateInfo = (s) => RTP_STATES[s] || RTP_STATES.Draft

// Aksi Workflow → kunci i18n (rtp.action.*) + gaya tombol
export const RTP_ACTIONS = {
  Submit: { key: 'submit', cls: 'brand' },
  Approve: { key: 'approve', cls: 'ok' },
  Reject: { key: 'reject', cls: 'danger' },
  'Mark as Paid': { key: 'paid', cls: 'brand' },
  Reopen: { key: 'reopen', cls: '' }
}

// Hitungan baris invoice — sama dengan server:
//   PPh = nominal × tarif%. Ditanggung Vendor → dipotong (net = nominal − PPh).
//   Ditanggung Perusahaan → tidak dipotong (net = nominal); PPh dicatat sebagai `borne` (beban perusahaan).
export const isCompanyBorne = (inv) => !!inv.tax_withheld && inv.tax_borne_by === 'Perusahaan'
export function invoiceCalc(inv) {
  const amount = Number(inv.amount) || 0
  const rate = inv.tax_withheld ? Number(inv.tax_rate) || 0 : 0
  const pph = Math.round(amount * rate) / 100
  const borne = isCompanyBorne(inv) ? pph : 0
  const tax = pph - borne
  return { amount, pph, tax, borne, net: Math.round((amount - tax) * 100) / 100 }
}

export const MAX_FILE_MB = 10

// Jenis pajak dipotong → akun utang pajak saat Finance membuat Purchase Invoice. Tarif awal hanya saran.
export const TAX_TYPES = ['PPh 23', 'PPh 21', 'PPh 4(2)']
export const DEFAULT_RATE = { 'PPh 23': 2, 'PPh 21': 2.5, 'PPh 4(2)': 10 }
export function setTaxType(inv, v) {
  inv.tax_type = v || ''
  if (v && !(Number(inv.tax_rate) > 0)) inv.tax_rate = DEFAULT_RATE[v]
}
// Data pajak baris ini sudah cukup untuk diajukan? (requireService: tujuan Wajib Pajak)
export function taxComplete(inv, requireService) {
  if (!inv.tax_withheld) return true
  const rate = Number(inv.tax_rate)
  return !!inv.tax_type && !!String(inv.tax_id || '').trim() && rate > 0 && rate < 100 &&
    (!requireService || !!String(inv.service_type || '').trim())
}
