import { fmtDate, type ChipTone } from './format'
import type { ExpiringRow, LeadStatus } from '../types'

export const LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'trial_booked', 'converted', 'lost']

export const LEAD_STATUS: Record<LeadStatus, { label: string; tone: ChipTone }> = {
  new: { label: 'Mới', tone: 'neutral' },
  contacted: { label: 'Đã liên hệ', tone: 'warn' },
  trial_booked: { label: 'Hẹn tập thử', tone: 'warn' },
  converted: { label: 'Đã chuyển hội viên', tone: 'ok' },
  lost: { label: 'Không thành công', tone: 'bad' },
}

export const PHAN_HOI = ['Đã chốt', 'Đã hẹn đến tập', 'Hẹn gọi lại', 'Không nghe máy', 'Không quan tâm']

export const needPt = (l: { note?: string | null; pt_name?: string | null }): string =>
  (l.note ?? '').includes('Cần PT tư vấn: Có') || l.pt_name ? 'Có' : (l.note ?? '').includes('Cần PT tư vấn: Không') ? 'Không' : ''

const NEED_PT_TAG = /Cần PT tư vấn:\s*(Có|Không)/
export const noteText = (n: string | null | undefined): string => (n ?? '').replace(/Cần PT tư vấn:\s*(Có|Không)\s*[;,.]?\s*/g, '').trim()
export const withNote = (old: string | null | undefined, text: string): string => {
  const tag = (old ?? '').match(NEED_PT_TAG)?.[0] ?? ''
  const t = text.trim()
  return tag ? (t ? `${tag}; ${t}` : tag) : t
}

export function leadErrorText(e: { status: number; code: string; message: string }): { phone?: string; form?: string } {
  if (e.code === 'DUPLICATE_PHONE') return { form: 'Số điện thoại đã là hội viên, không thể chuyển đổi' }
  if (e.code === 'ALREADY_CONVERTED') return { form: 'Khách này đã được chuyển thành hội viên' }
  return { form: e.message }
}

export function reminderText(r: Pick<ExpiringRow, 'name' | 'package_name' | 'end_date' | 'days_left'>): string {
  const when = r.days_left <= 0 ? 'hôm nay' : `ngày ${fmtDate(r.end_date)} (còn ${r.days_left} ngày)`
  return `Chào ${r.name}, gói ${r.package_name} của bạn tại DemoGym sẽ hết hạn ${when}. Bạn vui lòng liên hệ quầy lễ tân để gia hạn và tiếp tục tập luyện nhé. Cảm ơn bạn!`
}
