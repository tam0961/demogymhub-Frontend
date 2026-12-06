import type { TodayTasks } from '../types'
import { fmtMoney } from './format'

export interface TaskRow {
  key: string
  rank: number
  tone: 'bad' | 'warn' | 'yellow'
  title: string
  detail: string
  actionLabel: string
  to: string
}

const names = (xs: string[]) => {
  const head = xs.slice(0, 3).join(', ')
  return xs.length > 3 ? `${head} và ${xs.length - 3} người khác` : head
}

export interface TaskAllow { pt?: boolean; leads?: boolean; zns?: boolean }

const TICKET_NAME: Record<string, string> = { freeze: 'bảo lưu', transfer: 'chuyển nhượng', upgrade: 'nâng cấp', cancel: 'hủy' }

export function buildTasks(t: TodayTasks | null | undefined, allow: TaskAllow = { pt: true, leads: true, zns: true }): TaskRow[] {
  if (!t) return []
  const out: Omit<TaskRow, 'rank'>[] = []
  const a = t.awaiting_signature
  if (a.count > 0) {
    out.push({
      key: 'sign', tone: 'warn', title: `${a.count} hợp đồng chờ khách ký`, detail: names(a.items.map((i) => i.member_name)),
      actionLabel: 'Mở hợp đồng', to: a.count === 1 && a.items[0] ? `/contracts/${a.items[0].id}` : '/contracts',
    })
  }
  const u = t.unpaid
  if (u.count > 0) {
    out.push({ key: 'unpaid', tone: 'bad', title: `${u.count} hợp đồng còn nợ`, detail: `Còn thiếu ${fmtMoney(u.total_debt)}${u.items.some((i) => (i.overdue_days ?? 0) > 0) ? `, ${u.items.filter((i) => (i.overdue_days ?? 0) > 0).length} quá hạn` : ''}: ${names(u.items.map((i) => i.member_name))}`, actionLabel: 'Xem công nợ', to: '/debt' })
  }
  const e = t.expiring_in_2_days
  if (e.count > 0) {
    out.push({ key: 'expiring', tone: 'warn', title: `${e.count} hợp đồng hết hạn trong 2 ngày`, detail: names(e.items.map((i) => i.member_name)), actionLabel: 'Xem hợp đồng', to: '/contracts' })
  }
  const z = t.freeze_due
  if (z && z.count > 0) {
    out.push({ key: 'freeze', tone: 'warn', title: `${z.count} hợp đồng đến ngày tập lại, cần kích hoạt`, detail: names(z.items.map((i) => i.member_name)), actionLabel: 'Kích hoạt lại', to: z.count === 1 && z.items[0] ? `/contracts/${z.items[0].id}` : '/contracts' })
  }
  const tk = t.pending_tickets
  if (tk && tk.count > 0) {
    const wait = tk.items.filter((i) => i.status === 'pending').length
    out.push({ key: 'tickets', tone: 'yellow', title: `${tk.count} phiếu ${wait > 0 ? 'chờ duyệt hoặc ' : ''}chưa ký`, detail: tk.items.map((i) => `${i.member_name} (${TICKET_NAME[i.type] ?? i.type}${i.status === 'pending' ? ', chờ duyệt' : ', chưa ký'})`).slice(0, 3).join(', '), actionLabel: 'Xem phiếu', to: '/tickets' })
  }
  const pt = t.pt_overdue
  if (allow.pt && pt && pt.count > 0) {
    out.push({ key: 'pt', tone: 'warn', title: `${pt.count} buổi PT đã qua giờ chưa hoàn thành`, detail: pt.items.map((i) => `${i.trainer_name}${i.member_name ? ' - ' + i.member_name : ''}`).slice(0, 3).join(', '), actionLabel: 'Mở lịch PT', to: '/pt/one' })
  }
  const ld = t.leads_todo
  if (allow.leads && ld && ld.count > 0) {
    out.push({ key: 'leads', tone: 'warn', title: `${ld.count} khách tiềm năng cần liên hệ`, detail: names(ld.items.map((i) => i.name)), actionLabel: 'Xem khách tiềm năng', to: '/leads' })
  }
  const zf = t.zns_failed
  if (allow.zns && zf && zf.count > 0) {
    out.push({ key: 'zns', tone: 'bad', title: `${zf.count} tin Zalo gửi lỗi hôm nay`, detail: 'Kiểm tra số điện thoại hoặc mẫu tin trong lịch sử gửi', actionLabel: 'Xem lịch sử', to: '/settings/zns' })
  }
  const r = t.pending_refunds
  if (r.count > 0) {
    out.push({ key: 'refund', tone: 'yellow', title: `${r.count} yêu cầu hoàn tiền chờ duyệt`, detail: r.items.map((i) => `${i.contract_code} ${fmtMoney(i.amount)}`).slice(0, 3).join(', '), actionLabel: 'Xem phiếu thu', to: '/payments' })
  }
  return out.map((x, i) => ({ ...x, rank: i + 1 }))
}
