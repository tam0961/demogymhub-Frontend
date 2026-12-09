import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { fmtDate, fmtMoney, fmtTime, todayISO } from '../lib/format'
import { buildTasks } from '../lib/tasks'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { usePermission } from '../context/usePermission'
import { BranchTag, Button, EmptyState, Kpi, PageHeader, Panel } from '../components/ui'
import type { CheckinStats, Dashboard, DayTicketList, GroupClass, PtSession, TodayTasks } from '../types'

const REFRESH_MS = 30000
interface SchedItem { key: string; start: string; end: string; title: string; sub: string; done: boolean; cap?: { reg: number; cap: number } }
const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']

export default function Today() {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const { can } = usePermission()
  const nav = useNavigate()
  const branches = useMemo(() => user?.branches ?? [], [user])
  const [stats, setStats] = useState<CheckinStats | null>(null)
  const [closingTotal, setClosingTotal] = useState<number | null>(null)
  const [tickets, setTickets] = useState<DayTicketList['meta'] | null>(null)
  const [dash, setDash] = useState<Dashboard | null>(null)
  const [tasks, setTasks] = useState<TodayTasks | null>(null)
  const [summary, setSummary] = useState<{ revenue_today: number; collected_today: number; new_contracts_today: number; active_members: number; revenue_month: number } | null>(null)
  const [sched, setSched] = useState<SchedItem[] | null>(null)
  const kpiRef = useRef<HTMLDivElement>(null)
  const [tasksW, setTasksW] = useState<number | null>(null)
  const canCheckin = !!user?.can_checkin && can('checkins.create')
  const canRead = can('checkins.read')
  const canDash = can('reports.view')
  const canTasks = can('contracts.read')
  const canRevenue = can('reports.view_revenue')
  const canTickets = can('day_tickets.read')
  const canSched = can('pt_sessions.read')
  const k = dash?.contract_value_by_kind
  const revenue = canDash && k ? (k.member ?? 0) + (k.pt_1on1 ?? 0) + (k.pt_1on2 ?? 0) + (k.pt_group ?? 0) : summary?.revenue_today ?? null
  const collected = canDash ? dash?.revenue_today ?? null : summary?.collected_today ?? closingTotal
  const newContracts = canDash ? dash?.new_contracts_today : summary?.new_contracts_today

  const load = useCallback(async () => {
    const params = { branch_id: branchId ?? undefined }
    const jobs: Promise<void>[] = []
    if (canRead) jobs.push(api.get('/reports/checkin-stats', { params }).then((r) => setStats(r.data.data)).catch(() => {}))
    if (canTickets) jobs.push(api.get<DayTicketList>('/day-tickets', { params: { date: todayISO(), branch_id: branchId ?? undefined } }).then((r) => setTickets(r.data.meta)).catch(() => {}))
    if (canDash) jobs.push(api.get('/reports/dashboard', { params }).then((r) => setDash(r.data.data)).catch(() => {}))
    else if (canRevenue) jobs.push(api.get('/reports/daily-closing', { params }).then((r) => setClosingTotal(r.data.data.total)).catch(() => {}))
    if (canTasks) jobs.push(api.get('/reports/today-tasks', { params }).then((r) => setTasks(r.data.data)).catch(() => {}))
    if (canSched) {
      const d = new Date().toLocaleDateString('sv-SE')
      const p = { from: d, to: d, branch_id: branchId ?? undefined }
      jobs.push(Promise.all([api.get<{ data: PtSession[] }>('/pt/sessions', { params: p }), api.get<{ data: GroupClass[] }>('/pt/classes', { params: p })]).then(([a, b]) => {
        const one: SchedItem[] = a.data.data.filter((x) => x.status !== 'cancelled').map((x) => ({ key: `s${x.id}`, start: x.start_at, end: x.end_at, title: `PT 1:1${x.member ? ` - ${x.member.name}` : ''}`, sub: x.trainer.name, done: x.status === 'completed' || x.status === 'no_show' }))
        const grp: SchedItem[] = b.data.data.filter((x) => x.status !== 'cancelled').map((x) => ({ key: `c${x.id}`, start: x.start_at, end: x.end_at, title: x.title, sub: x.trainer?.name ?? 'Chưa có PT', done: x.status === 'completed', cap: { reg: x.registered, cap: x.capacity } }))
        setSched([...one, ...grp].sort((m, n) => m.start.localeCompare(n.start)))
      }).catch(() => setSched([])))
    }
    if (canDash || canTasks) jobs.push(api.get('/reports/today-summary', { params }).then((r) => setSummary(r.data.data)).catch(() => {}))
    await Promise.all(jobs)
  }, [canRead, canDash, canRevenue, canTasks, canTickets, canSched, branchId])

  useLayoutEffect(() => {
    const el = kpiRef.current
    if (!el) return
    const measure = () => {
      const g = el.children[1] as HTMLElement | undefined
      if (!g) return
      const box = el.getBoundingClientRect()
      const scale = el.offsetWidth ? box.width / el.offsetWidth : 1
      setTasksW(Math.round((g.getBoundingClientRect().right - box.left) / scale))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    Array.from(el.children).forEach((c) => ro.observe(c))
    return () => ro.disconnect()
  }, [stats, summary, tasks, tickets])

  useEffect(() => {
    load()
    const t = setInterval(load, REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  const now = new Date()
  const scope = branchId || branches.length === 1 ? (branches.find((b) => b.id === branchId) ?? branches[0])?.name : `Tất cả chi nhánh: ${branches.map((b) => b.name).join(', ')}`
  const sub = `${WEEKDAYS[now.getDay()]}, ${fmtDate(now.toISOString())}. ${scope ?? ''}`
  const rows = buildTasks(tasks, { pt: can('pt_sessions.read'), leads: can('leads.read'), zns: can('system.manage_settings') })

  return (
    <>
      <PageHeader title="Hôm nay" sub={sub} action={can('reports.view') && <Button onClick={() => nav('/reports')}>Hiệu suất kinh doanh</Button>} />

      <div className="kpi-groups" ref={kpiRef}>
        <fieldset className="kpi-group kpi-group-sm">
          <legend className="kpi-group-t">Khách vào phòng</legend>
          <div className="kpi-group-in">
          <Kpi value={stats ? stats.totals.checkins_today : '-'} label="Khách check-in" />
          {stats && !canCheckin && <Kpi value={stats.totals.denied_today} label="Từ chối" />}
          {canTickets && <Kpi value={tickets ? fmtMoney(tickets.total) : '-'} label="Vé lẻ đã bán" />}
          </div>
        </fieldset>
        <fieldset className="kpi-group">
          <legend className="kpi-group-t">Doanh thu hôm nay</legend>
          <div className="kpi-group-in">
          <Kpi value={revenue != null ? fmtMoney(revenue) : '-'} label="Doanh thu" />
          <Kpi value={collected != null ? fmtMoney(collected) : '-'} label="Thực thu" />
          <Kpi value={newContracts ?? '-'} label="Hợp đồng mới" />
          </div>
        </fieldset>
        <fieldset className="kpi-group">
          <legend className="kpi-group-t">Cần theo dõi</legend>
          <div className="kpi-group-in">
          <Kpi value={canTasks && tasks ? fmtMoney(tasks.unpaid.total_debt) : '-'} label="Công nợ cần thu" />
          <Kpi value={canTasks && tasks?.due_today ? fmtMoney(tasks.due_today.total) : '-'} label={`Đến hạn hôm nay${tasks?.due_today?.count ? ` (${tasks.due_today.count})` : ''}`} />
          <Kpi value={canTasks && tasks ? tasks.expiring_in_2_days.count : '-'} label="Khách hết hạn" />
          </div>
        </fieldset>
        {(canDash || canTasks) && (
          <fieldset className="kpi-group">
            <legend className="kpi-group-t">Tổng quan</legend>
            <div className="kpi-group-in">
            <Kpi value={summary ? summary.active_members : '-'} label="Member active" />
            <Kpi value={summary ? fmtMoney(summary.revenue_month) : '-'} label={`Doanh thu tháng ${now.getMonth() + 1}`} />
            </div>
          </fieldset>
        )}
      </div>

      {!canCheckin && stats && (
        <div className="branch-panels">
          {stats.branches.map((b, i) => <BranchStat key={b.branch.id} s={b} color={`var(--c${(i % 6) + 1})`} />)}
        </div>
      )}

      <div className="today-cols">
      {canTasks && (
        <div className="tasks-narrow" style={{ width: tasksW ?? undefined }}>
        <Panel title="Cần xử lý" count={`${rows.length} việc`} flush>
          {rows.length === 0 && <EmptyState title="Không có việc cần xử lý" />}
          {rows.map((t) => (
            <div key={t.key} className="task">
              <span className={`task-rank rank-${t.tone}`}>{t.rank}</span>
              <div className="task-main">
                <div className="task-title">{t.title}</div>
                <div className="task-detail">{t.detail}</div>
              </div>
              <Button small onClick={() => nav(t.to)}>{t.actionLabel}</Button>
            </div>
          ))}
        </Panel>
        </div>
      )}
      {canSched && (
        <div className="today-sched">
          <Panel title="Lịch PT hôm nay" count={sched ? `${sched.length} ca` : ''} flush>
            {sched && sched.length === 0 && <EmptyState title="Hôm nay không có ca PT hay lớp nhóm" />}
            {(sched ?? []).map((c) => {
              const t = Date.now()
              const live = !c.done && new Date(c.start).getTime() <= t && t < new Date(c.end).getTime()
              const full = !!c.cap && c.cap.reg >= c.cap.cap
              return (
                <div key={c.key} className={`sched-row${c.done ? ' done' : ''}${live ? ' live' : ''}`}>
                  <span className="sched-time">{fmtTime(c.start)}<small>{fmtTime(c.end)}</small></span>
                  <div className="sched-main">
                    <div className="task-title">{c.title}</div>
                    <div className="task-detail">{c.sub}</div>
                  </div>
                  {c.done ? <span className="sched-tag">Đã xong</span> : live ? <span className="sched-tag live">Đang diễn ra</span> : c.cap && <span className={`sched-tag ${full ? 'bad' : ''}`}>{full ? 'Đầy' : `${c.cap.reg}/${c.cap.cap}`}</span>}
                </div>
              )
            })}
          </Panel>
        </div>
      )}
      </div>
    </>
  )
}

function BranchStat({ s, color }: { s: CheckinStats['branches'][number]; color: string }) {
  const max = Math.max(1, ...s.by_hour.map((h) => h.count))
  return (
    <section className="panel stat-card" aria-label={`Thống kê ${s.branch.name}`}>
      <div className="stat-head"><BranchTag branch={s.branch} /></div>
      <div className="stat-nums">
        <div><b>{s.checkins_today}</b><span>Lượt vào</span></div>
        <div><b className={s.denied_today ? 'text-bad' : ''}>{s.denied_today}</b><span>Từ chối</span></div>
        <div><b>{s.inside_now}</b><span>Đang tập</span></div>
      </div>
      <svg className="spark" viewBox="0 0 120 28" role="img" aria-label={`Lượt vào theo giờ, ${s.branch.name}`}>
        {s.by_hour.map((h, i) => <rect key={h.hour} x={i * 9} y={28 - (h.count / max) * 26} width={7} height={(h.count / max) * 26} rx={1.5} fill={color}><title>{`${h.hour}h: ${h.count}`}</title></rect>)}
      </svg>
    </section>
  )
}
