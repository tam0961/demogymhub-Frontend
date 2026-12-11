import { api } from './api'
import { contractValues, docMainHtml, renderDocHtml } from './printDoc'
import { downloadBlob, fmtDate, fmtMoney } from './format'
import { loadPrinter } from './printSettings'
import { daysBetween, TICKET_LABEL, type TicketType } from './tickets'
import type { Contract, Ticket } from '../types'
import { fillMail, type EventMailCfg } from './mailEvents'

interface Tpl { key: string; title: string; body: string }
interface Payload { until?: string; to_member?: { name?: string; phone?: string; email?: string; dob?: string; id_number?: string; address?: string }; applied?: { from?: { name?: string; code?: string; phone?: string } } }

const TEMPLATE_KEY: Partial<Record<TicketType, string>> = { freeze: 'freeze_form', transfer: 'transfer_form', upgrade: 'upgrade_form' }
const FALLBACK: Record<string, Tpl> = {
  freeze_form: { key: 'freeze_form', title: 'PHIẾU BẢO LƯU HỢP ĐỒNG', body: 'TH GYM & FITNESS - {{chi_nhanh}}\n\nHợp đồng: {{ma_hop_dong}} - {{goi_tap}}\nHội viên: {{ten_hoi_vien}} (Mã: {{ma_hoi_vien}})\nBảo lưu từ: {{bao_luu_tu}}   đến: {{bao_luu_den}}\nSố ngày bảo lưu: {{so_ngay_bao_luu}}\nSố ngày còn lại của hợp đồng: {{so_ngay_con}}\nLý do: {{ly_do}}' },
  transfer_form: { key: 'transfer_form', title: 'PHIẾU CHUYỂN NHƯỢNG HỢP ĐỒNG', body: 'TH GYM & FITNESS - {{chi_nhanh}}\n\nHợp đồng: {{ma_hop_dong}} - {{goi_tap}}\nNgười chuyển: {{ten_hoi_vien}} (Mã: {{ma_hoi_vien}})\nNgười nhận: {{nguoi_nhan}} - {{sdt_nguoi_nhan}}\nPhí chuyển nhượng: {{phi_chuyen_nhuong}}\nLý do: {{ly_do}}' },
  upgrade: { key: 'upgrade', title: 'PHIẾU NÂNG CẤP GÓI TẬP', body: 'TH GYM & FITNESS - {{chi_nhanh}}\n\nHợp đồng: {{ma_hop_dong}} - {{goi_tap}}\nHội viên: {{ten_hoi_vien}} (Mã: {{ma_hoi_vien}})\nKhách đóng thêm: {{phi_nang_cap}}\nGhi chú: {{ly_do}}' },
  upgrade_form: { key: 'upgrade_form', title: 'PHIẾU NÂNG CẤP GÓI TẬP', body: 'TH GYM & FITNESS - {{chi_nhanh}}\n\nHợp đồng: {{ma_hop_dong}} - {{goi_tap}}\nHội viên: {{ten_hoi_vien}} (Mã: {{ma_hoi_vien}})\nKhách đóng thêm: {{phi_nang_cap}}\nGhi chú: {{ly_do}}' },
}

export function ticketValues(c: Contract & { branch?: { name: string } | null }, t: Ticket): Record<string, string> {
  const base = contractValues(c)
  const p = (t.payload ?? {}) as Payload
  const reason = t.reason || '-'
  if (t.type === 'freeze') {
    const from = t.created_at.slice(0, 10)
    const frozen = (c.events ?? []).filter((e) => e.type === 'frozen')
    const near = frozen.sort((a, b) => Math.abs(Date.parse(a.created_at) - Date.parse(t.created_at)) - Math.abs(Date.parse(b.created_at) - Date.parse(t.created_at)))[0]
    const left = (near?.diff as { remaining_days?: number } | null)?.remaining_days
    return { ...base, bao_luu_tu: fmtDate(from), bao_luu_den: fmtDate(p.until), so_ngay_bao_luu: p.until ? String(Math.max(0, daysBetween(from, p.until))) : '-', so_ngay_con: left != null ? String(left) : '-', phi_bao_luu: fmtMoney(0), ly_do: reason }
  }
  if (t.type === 'transfer') {
    const f = p.applied?.from
    return { ...base, ten_hoi_vien: f?.name ?? base.ten_hoi_vien, ma_hoi_vien: f?.code ?? base.ma_hoi_vien, sdt: f?.phone ?? base.sdt, nguoi_nhan: p.to_member?.name ?? c.member.name, sdt_nguoi_nhan: p.to_member?.phone ?? c.member.phone, nguoi_nhan_ngay_sinh: fmtDate(p.to_member?.dob), nguoi_nhan_cccd: p.to_member?.id_number ?? '-', nguoi_nhan_dia_chi: p.to_member?.address ?? '-', nguoi_nhan_email: p.to_member?.email ?? '-', phi_chuyen_nhuong: fmtMoney(t.fee), ly_do: reason }
  }
  return { ...base, phi_nang_cap: fmtMoney(Math.max(0, t.fee)), ngay_nang_cap: fmtDate(t.created_at.slice(0, 10)), ly_do: reason }
}

function ticketRows(c: Contract, t: Ticket): [string, string][] {
  const p = (t.payload ?? {}) as Payload
  if (t.type === 'freeze') {
    const left = ticketValues(c, t).so_ngay_con
    return [['Họ và tên Khách', c.member.name], ['Gói tập', left === '-' ? c.package.name : `${c.package.name} - còn lại ${left} ngày`], ['Bảo lưu đến', fmtDate(p.until)]]
  }
  const rows: [string, string][] = [['Hội viên', c.member.name], ['Hợp đồng', `${c.code} - ${c.package.name}`]]
  if (t.type === 'transfer') rows.push(['Người nhận', [p.to_member?.name, p.to_member?.phone].filter(Boolean).join(' - ')], ['Phí chuyển nhượng', fmtMoney(t.fee)])
  if (t.type === 'upgrade') rows.push(['Khách đóng thêm', fmtMoney(Math.max(0, t.fee))])
  return rows
}

export async function loadTicketDoc(t: Ticket) {
  const key = TEMPLATE_KEY[t.type] ?? 'upgrade'
  const [{ data: cd }, tpls, mailCfg] = await Promise.all([
    api.get<{ data: Contract }>(`/contracts/${t.contract_id}`),
    api.get<{ data: Tpl[] }>('/settings/print-templates').then((r) => r.data.data).catch(() => [] as Tpl[]),
    api.get<{ data: Record<string, EventMailCfg> }>('/settings/event-mail').then((r) => r.data.data[`ticket_${t.type}`] ?? null).catch(() => null),
  ])
  const tpl = tpls.find((x) => x.key === key) ?? FALLBACK[key]
  const values = ticketValues(cd.data, t)
  return {
    to: cd.data.member.email?.trim() ?? '',
    branchId: cd.data.branch_id,
    rows: ticketRows(cd.data, t),
    subject: fillMail(mailCfg?.subject ?? '{{loai_phieu}} {{ma_hop_dong}} - TH Gym', { loai_phieu: `Phiếu ${TICKET_LABEL[t.type].toLowerCase()}`, ma_hop_dong: cd.data.code, ten_hoi_vien: cd.data.member.name, bao_luu_den: fmtDate((t.payload as Payload | null)?.until), nguoi_nhan: (t.payload as Payload | null)?.to_member?.name ?? '' }),
    main: docMainHtml(tpl.title, tpl.body, values),
    html: renderDocHtml(tpl.title, tpl.body, values, false, loadPrinter()),
  }
}

export function printHtml(html: string) {
  const f = document.createElement('iframe')
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  f.srcdoc = html
  f.onload = () => {
    const w = f.contentWindow
    if (w) { w.focus(); w.print() }
    setTimeout(() => f.remove(), 60000)
  }
  document.body.appendChild(f)
}

export const emailTicket = (t: Ticket, subject: string, html: string) => api.post(`/tickets/${t.id}/email`, { subject, html })

export type SignParty = 'transferor' | 'receiver'
export const signTicket = (t: Ticket, signature: string, party?: SignParty) => api.post<{ data: { signed: boolean; emailed: boolean; to: string | null; waiting_for?: SignParty } }>(`/tickets/${t.id}/sign`, party ? { signature, party } : { signature }).then((r) => r.data.data)

export async function downloadTicketPdf(t: Ticket) {
  const r = await api.get<Blob>(`/tickets/${t.id}/pdf`, { responseType: 'blob' })
  downloadBlob(r.data, `${t.contract_code}-${t.type}.pdf`)
}
