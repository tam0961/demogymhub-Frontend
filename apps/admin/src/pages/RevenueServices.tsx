import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtMoney, fmtTr, todayISO } from '../lib/format'
import { useBranch } from '../context/BranchContext'
import { DataTable, PageHeader, Panel, Select, type Column } from '../components/ui'

interface Item { name: string; group: 'gym' | 'pt' | 'group'; contracts: number; revenue: number; average: number | null; share: number }
interface Data { days: number; total: number; groups: { key: 'gym' | 'pt' | 'group'; revenue: number }[]; items: Item[] }

const dow = (iso: string) => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7
const monthStart = (iso: string, n = 0) => { const d = new Date(iso + 'T00:00:00Z'); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10) }
const RANGES: { v: string; label: string; get: (t: string) => [string, string] }[] = [
  { v: 'today', label: 'Hôm nay', get: (t) => [t, t] },
  { v: 'yesterday', label: 'Hôm qua', get: (t) => [shift(t, -1), shift(t, -1)] },
  { v: 'week', label: 'Tuần này', get: (t) => [shift(t, -dow(t)), t] },
  { v: 'lastweek', label: 'Tuần trước', get: (t) => [shift(t, -dow(t) - 7), shift(t, -dow(t) - 1)] },
  { v: 'month', label: 'Tháng này', get: (t) => [monthStart(t), t] },
  { v: 'lastmonth', label: 'Tháng trước', get: (t) => [monthStart(t, -1), shift(monthStart(t), -1)] },
  { v: '7', label: '7 ngày qua', get: (t) => [shift(t, -6), t] },
  { v: '30', label: '30 ngày qua', get: (t) => [shift(t, -29), t] },
  { v: '90', label: '90 ngày qua', get: (t) => [shift(t, -89), t] },
  { v: '365', label: '12 tháng qua', get: (t) => [shift(t, -364), t] },
]
const GROUP: Record<string, { label: string; color: string }> = { gym: { label: 'Gym', color: 'var(--brand)' }, pt: { label: 'PT', color: 'var(--c2)' }, group: { label: 'Lớp nhóm', color: 'var(--c3)' } }
const shift = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
const pct = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')}%`
const compact = (n: number) => (Math.abs(n) >= 1e6 ? fmtTr(n) : fmtMoney(n))

function Donut({ parts, total }: { parts: { color: string; value: number }[]; total: number }) {
  const r = 52
  const c = 2 * Math.PI * r
  let acc = 0
  return (
    <svg viewBox="0 0 140 140" width={150} height={150} role="img" aria-label="Tỷ trọng doanh thu">
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="22" />
      {total > 0 && parts.filter((p) => p.value > 0).map((p, i) => {
        const len = (p.value / total) * c
        const el = <circle key={i} cx="70" cy="70" r={r} fill="none" stroke={p.color} strokeWidth="22" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />
        acc += len
        return el
      })}
      <text x="70" y="64" textAnchor="middle" fontSize="11" fill="var(--muted)">Tổng</text>
      <text x="70" y="84" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)">{compact(total)}</text>
    </svg>
  )
}

export default function RevenueServices() {
  const { branchId } = useBranch()
  const [from, setFrom] = useState(() => shift(todayISO(), -29))
  const [to, setTo] = useState(todayISO)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!from || !to || from > to) { setError('Khoảng ngày không hợp lệ'); setLoading(false); return }
    setLoading(true)
    setError('')
    try {
      const r = await api.get<{ data: Data }>('/reports/revenue-services', { params: { from, to, branch_id: branchId ?? undefined } })
      setData(r.data.data)
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [from, to, branchId])
  useEffect(() => { load() }, [load])

  const columns: Column<Item>[] = [
    { key: 'name', header: 'Dịch vụ', sortValue: (i) => i.name, render: (i) => <><span className="cell-main">{i.name}</span><div className="cell-sub">{GROUP[i.group].label}</div></> },
    { key: 'contracts', header: 'Hợp đồng', className: 'num', sortValue: (i) => i.contracts, render: (i) => i.contracts },
    { key: 'revenue', header: 'Doanh thu', className: 'num', sortValue: (i) => i.revenue, render: (i) => fmtMoney(i.revenue) },
    { key: 'avg', header: 'Bình quân', className: 'num', sortValue: (i) => i.average ?? 0, render: (i) => (i.average == null ? '-' : fmtMoney(i.average)) },
    { key: 'share', header: 'Tỷ trọng', className: 'num', sortValue: (i) => i.share, render: (i) => pct(i.share) },
  ]

  return (
    <>
      <PageHeader
        title="Doanh thu theo dịch vụ"
        sub="Dịch vụ nào đang gánh doanh thu."
        action={(
          <div style={{ display: 'flex', gap: 8, flexWrap: 'nowrap', alignItems: 'center', whiteSpace: 'nowrap' }}>
            <Select aria-label="Chọn nhanh" value="" onChange={(e) => { const r = RANGES.find((x) => x.v === e.target.value); if (r) { const [f, t] = r.get(todayISO()); setFrom(f); setTo(t) } }}>
              <option value="">Chọn nhanh</option>
              {RANGES.map((r) => <option key={r.v} value={r.v}>{r.label}</option>)}
            </Select>
            <span className="muted">Từ ngày</span><input className="input" style={{ width: 132, padding: '6px 8px' }} type="date" aria-label="Từ ngày" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            <span className="muted">Đến ngày</span><input className="input" style={{ width: 132, padding: '6px 8px' }} type="date" aria-label="Đến ngày" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
        )}
      />
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, alignItems: 'start' }}>
        <Panel title="Tỷ trọng">
          {data && (
            <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
              <Donut total={data.total} parts={data.groups.map((g) => ({ color: GROUP[g.key].color, value: g.revenue }))} />
              <ul className="plain-list" style={{ flex: 1, minWidth: 200 }}>
                {data.groups.map((g) => (
                  <li key={g.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                    <span><i className="ptg-sw" style={{ background: GROUP[g.key].color, display: 'inline-block', marginRight: 8 }} />{GROUP[g.key].label}</span>
                    <b>{compact(g.revenue)} ({pct(data.total > 0 ? g.revenue / data.total : 0)})</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
        <Panel title="Ghi chú">
          <p className="muted">Số liệu lấy từ các khoản thanh toán đã ghi nhận, đã trừ tiền hoàn. "Hợp đồng" là số hợp đồng có thanh toán trong kỳ. Bình quân là doanh thu chia cho số hợp đồng.</p>
        </Panel>
      </div>
      <div style={{ marginTop: 16 }}>
        <Panel title="Chi tiết theo gói" flush>
          <DataTable columns={columns} rows={data?.items ?? []} rowKey={(i) => `${i.group}-${i.name}`} loading={loading} error={error} emptyText="Chưa có doanh thu trong kỳ" itemLabel="gói" />
        </Panel>
      </div>
    </>
  )
}
