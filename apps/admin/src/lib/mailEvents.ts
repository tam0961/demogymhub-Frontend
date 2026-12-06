export type MailEventKey = 'new_contract' | 'ticket_freeze' | 'ticket_transfer' | 'ticket_upgrade'
export const isTicketMail = (k: MailEventKey) => k.startsWith('ticket_')
export interface EventMailCfg { enabled: boolean; subject: string; intro: string; footer: string; attach: boolean }

export const fillMail = (tpl: string, v: Record<string, string>) => tpl.replace(/\{\{(\w+)\}\}/g, (m, k: string) => v[k] ?? m)

const BASE = ['{{ten_hoi_vien}}', '{{ma_hop_dong}}', '{{goi_tap}}', '{{ngay_bat_dau}}', '{{ngay_het_han}}']
export const MAIL_VARS: Record<MailEventKey, string[]> = {
  new_contract: BASE,
  ticket_freeze: ['{{ten_hoi_vien}}', '{{ma_hop_dong}}', '{{bao_luu_den}}', '{{loai_phieu}}'],
  ticket_transfer: ['{{ten_hoi_vien}}', '{{ma_hop_dong}}', '{{nguoi_nhan}}', '{{loai_phieu}}'],
  ticket_upgrade: ['{{ten_hoi_vien}}', '{{ma_hop_dong}}', '{{loai_phieu}}'],
}

export const MAIL_SAMPLE: Record<string, string> = {
  ten_hoi_vien: 'Nguyễn Văn A', ma_hop_dong: 'HD00178', goi_tap: 'Gói 3 tháng', ngay_bat_dau: '01/12/2026', ngay_het_han: '01/03/2027',
  so_ngay_con: '7', so_tien_no: '2.000.000', ngay_hen: '10/12/2026', loai_phieu: 'Phiếu bảo lưu', loai_phieu_thuong: 'phiếu bảo lưu', bao_luu_den: '01/01/2027', nguoi_nhan: 'Trần Văn B',
}
