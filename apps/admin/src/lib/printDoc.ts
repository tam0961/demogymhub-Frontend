import DOMPurify from 'dompurify'
import { GENDER_LABEL, METHOD_LABEL, fmtDate, fmtDateTime, fmtMoney, todayISO } from './format'
import { paymentCode } from './contracts'
import { paperCss, type PrinterSettings } from './printSettings'
import type { Contract, Payment } from '../types'

export const fillTemplate = (text: string, values: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => values[k] ?? m)
const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)

export const isHtmlBody = (b: string) => /^\s*<(p|div|h[1-6]|table|img|ul|ol|section|blockquote)[\s>/]/i.test(b)
export const textToHtml = (t: string) => t.split('\n').map((l) => `<p>${escapeHtml(l).replace(/ {2,}/g, (m) => '&nbsp;'.repeat(m.length))}</p>`).join('')
export const bodyHtml = (body: string, values: Record<string, string>) =>
  isHtmlBody(body)
    ? DOMPurify.sanitize(body.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in values ? escapeHtml(values[k]) : m))).replace(/<p([^>]*)><\/p>/g, '<p$1><br></p>')
    : `<pre>${escapeHtml(fillTemplate(body, values))}</pre>`

export const templateKeyOf = (category: string | undefined) => (category === 'pt_group' ? 'contract_pt_group' : category === 'pt_1on1' || category === 'pt_1on2' ? 'contract_pt' : 'contract_member')

const monthsBetween = (a: string | null, b: string | null) => (a && b ? String(Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86400000 / 30.4))) : '-')

export function contractValues(c: Contract & { branch?: { name: string } | null }): Record<string, string> {
  const first = [...(c.payments ?? [])].sort((x, y) => x.created_at.localeCompare(y.created_at))[0]
  const method = first?.method ?? c.last_payment_method
  return {
    gioi_tinh: c.member.gender ? (GENDER_LABEL as Record<string, string>)[c.member.gender] ?? '-' : '-', ngay_sinh: c.member.dob ? fmtDate(c.member.dob) : '-', email: c.member.email ?? '-',
    so_buoi: c.sessions_total != null ? String(c.sessions_total) : '-', so_thang: monthsBetween(c.start_date, c.end_date), loai_hop_dong: c.renewed_from_id ? 'Gia hạn' : 'Mới',
    han_thanh_toan: c.due_date ? fmtDate(c.due_date) : '-', gia_tri_goi: fmtMoney(c.total_amount + c.discount), giam_gia: fmtMoney(c.discount), phuong_thuc: method ? METHOD_LABEL[method] : '-',
    chi_nhanh: c.branch?.name ?? '', ten_hoi_vien: c.member.name, ma_hoi_vien: c.member.code, sdt: c.member.phone,
    ma_hop_dong: c.code, goi_tap: c.package.name, ngay_bat_dau: c.start_date ? fmtDate(c.start_date) : '-', ngay_het_han: c.end_date ? fmtDate(c.end_date) : '-', han_su_dung: c.usage_deadline ? fmtDate(c.usage_deadline) : '-', ma_hd_member_tang_kem: c.bundled_contracts?.length ? c.bundled_contracts.map((b) => b.code).join(', ') : '-',
    tong_tien: fmtMoney(c.total_amount), da_thanh_toan: fmtMoney(c.paid_amount), con_thieu: fmtMoney(c.debt_amount),
    nhan_vien_sale: c.sale?.name ?? '-', pt_phu_trach: c.pt?.name ?? '-', ngay_in: fmtDate(todayISO()),
    so_ngay_bao_luu: '-', bao_luu_tu: '-', bao_luu_den: '-', phi_bao_luu: '-', so_buoi_con: c.sessions_left != null ? String(c.sessions_left) : '-', so_ngay_con: '-', ly_do: '-', nguoi_nhan: '-', sdt_nguoi_nhan: '-', phi_chuyen_nhuong: '-',
  }
}

export function receiptValues(c: Contract & { branch?: { name: string } | null }, p: Payment, staff: string | null): Record<string, string> {
  return { ...contractValues(c), ma_phieu_thu: paymentCode(p), ngay_thu: fmtDateTime(p.created_at), so_tien: fmtMoney(p.amount), hinh_thuc: METHOD_LABEL[p.method], nhan_vien_thu: staff ?? '-', ghi_chu: p.note ?? '' }
}

export interface TrainingAppendixRow { start_at: string; trainer: string | null; signature?: string | null }

export function trainingAppendixHtml(values: Record<string, string>, rows: TrainingAppendixRow[], total: number | null): string {
  const list = [...rows].sort((a, b) => a.start_at.localeCompare(b.start_at))
  const n = Math.max(total ?? 0, list.length)
  const body = Array.from({ length: n }, (_, i) => {
    const r = list[i]
    return `<tr><td>${i + 1}</td><td>${r ? escapeHtml(fmtDate(r.start_at)) : ''}</td><td>${r ? escapeHtml(r.trainer ?? '-') : ''}</td><td class="sig">${r?.signature ? `<img src="${r.signature}" alt="Chữ ký">` : ''}</td></tr>`
  }).join('')
  const empty = n === 0 ? '<tr><td colspan="4" style="text-align:center;color:#666">Chưa có buổi tập nào</td></tr>' : ''
  return `<h1>PHỤ LỤC: LỊCH SỬ TẬP LUYỆN</h1><p>Hợp đồng: ${escapeHtml(values.ma_hop_dong ?? '')} - ${escapeHtml(values.goi_tap ?? '')}<br>Hội viên: ${escapeHtml(values.ten_hoi_vien ?? '')} (Mã: ${escapeHtml(values.ma_hoi_vien ?? '')})</p><table><thead><tr><th>Buổi thứ</th><th>Ngày tập</th><th>HLV</th><th>Chữ ký của khách</th></tr></thead><tbody>${body}${empty}</tbody></table>`
}

export function docMainHtml(title: string, body: string, values: Record<string, string>): string {
  return `${isHtmlBody(body) ? '' : `<h1 style="text-align:center">${escapeHtml(fillTemplate(title, values))}</h1>`}${bodyHtml(body, values)}`
}

export function renderDocHtml(title: string, body: string, values: Record<string, string>, withBar = true, printer?: PrinterSettings, appendix?: string): string {
  const t = escapeHtml(fillTemplate(title, values))
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${t}</title><style>body{font:14px/1.7 'Be Vietnam Pro',Arial,sans-serif;margin:0;color:#111}.bar{position:sticky;top:0;background:#f4f4f2;border-bottom:1px solid #ddd;padding:10px 40px;display:flex;justify-content:flex-end}.bar button{font:inherit;padding:6px 14px;border:1px solid #bbb;border-radius:6px;background:#fff;cursor:pointer}main{max-width:780px;margin:24px auto;padding:0 40px 60px}h1{text-align:center;font-size:20px}pre{white-space:pre-wrap;font:inherit}main table{width:100%;border-collapse:collapse}main td,main th{padding:4px 8px;vertical-align:top}main img{max-width:100%;position:relative;z-index:5;filter:url(#img-ink)}main p{margin:0 0 6px}main h1,main h2,main h3{margin:10px 0 6px}.appendix{max-width:780px;margin:0 auto;padding:0 40px 60px;page-break-before:always}.appendix table{width:100%;border-collapse:collapse}.appendix th,.appendix td{border:1px solid #444;padding:6px 10px;text-align:left}.appendix td.sig{height:56px;width:160px}.appendix td.sig img{max-height:48px;max-width:150px;filter:url(#sig-blue)}@media print{.bar{display:none}main{margin:0}}${printer ? paperCss(printer) : '@page{size:A4;margin:14mm}'}</style></head><body>${withBar ? '<div class="bar"><button onclick="window.print()">In hoặc lưu thành PDF</button></div>' : ''}<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="img-ink" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="2.5"/></feComponentTransfer></filter><filter id="sig-blue" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.22  0 0 0 0 0.78  0 0 0 1.6 0"/></filter></svg><main>${isHtmlBody(body) ? '' : `<h1>${t}</h1>`}${bodyHtml(body, values)}</main>${appendix ? `<section class="appendix">${appendix}</section>` : ''}</body></html>`
}
