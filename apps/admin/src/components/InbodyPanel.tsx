import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDate } from '../lib/format'
import { changeText, trendLines, type TrendKey } from '../lib/inbody'
import type { InbodyRecord, ListResp } from '../types'

const SERIES: { key: TrendKey; label: string; unit: string; color: string }[] = [
  { key: 'weight', label: 'Cân nặng', unit: 'kg', color: 'var(--c1)' },
  { key: 'body_fat', label: 'Mỡ cơ thể', unit: '%', color: 'var(--c2)' },
  { key: 'muscle', label: 'Khối lượng cơ', unit: 'kg', color: 'var(--c3)' },
]

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })

const W = 1000
const H = 300
const PAD = 40

function InbodyChart({ records }: { records: InbodyRecord[] }) {
  const lines = trendLines(records, W, H - 30, PAD)
  const dates = lines[0].points
  const step = Math.max(1, Math.ceil(dates.length / 8))
  const labelY = lines.map(() => [] as number[])
  dates.forEach((_, i) => {
    const order = lines.map((l, li) => ({ li, y: l.points[i].y })).sort((p, q) => p.y - q.y || p.li - q.li)
    let prev = 0
    order.forEach((o, k) => {
      const y = k === 0 ? o.y - 9 : Math.max(o.y + 17, prev + 15)
      labelY[o.li][i] = y
      prev = y
    })
  })
  return (
    <div className="inbody-chart">
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 6 }}>
        {SERIES.map((s) => {
          const c = changeText(records, s.key)
          return (
            <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 999, background: s.color }} />
              <strong>{s.label} ({s.unit})</strong>
              {c && <span className="cell-sub">{c}</span>}
            </span>
          )
        })}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ cân nặng, mỡ cơ thể và khối lượng cơ" style={{ width: '100%', height: 'auto' }}>
        <line x1={PAD} x2={W - PAD} y1={H - 30} y2={H - 30} stroke="var(--line)" />
        {lines.map((l, li) => {
          const s = SERIES.find((x) => x.key === l.key)!
          return (
            <g key={l.key}>
              {l.points.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" points={l.points.map((p) => `${p.x},${p.y}`).join(' ')} />}
              {l.points.map((p, i) => (
                <g key={p.date + i}>
                  <circle cx={p.x} cy={p.y} r={4} fill={s.color}><title>{`${s.label} ${p.value} ${s.unit}, ${fmtDate(p.date)}${p.at ? ' ' + hhmm(p.at) : ''}`}</title></circle>
                  <text x={p.x} y={labelY[li][i]} textAnchor="middle" fontSize={12} fontWeight={600} fill={s.color === 'var(--c1)' ? 'var(--brand-deep)' : s.color}>{p.value}</text>
                </g>
              ))}
            </g>
          )
        })}
        {dates.map((p, i) => (i % step === 0 || i === dates.length - 1) && (
          <text key={p.date + i} x={p.x} y={H - 8} textAnchor="middle" fontSize={12} fill="var(--muted)">{fmtDate(p.date).slice(0, 5)}{p.at ? ` ${hhmm(p.at)}` : ''}</text>
        ))}
      </svg>
    </div>
  )
}

export function InbodyPanel({ memberId }: { memberId: string }) {
  const [rows, setRows] = useState<InbodyRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get<ListResp<InbodyRecord>>(`/members/${memberId}/inbody`)
      setRows(data.data)
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [memberId])
  useEffect(() => { load() }, [load])

  return (
    <section aria-label="InBody">
      <h3 className="prof-sec" style={{ margin: '0 0 10px' }}>Chỉ số InBody</h3>
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? <div className="hint-muted">Đang tải...</div> : rows.length === 0 ? (
        <div className="hint-muted">Chưa có lần đo InBody. Kết quả được nhập từ file CSV của máy InBody.</div>
      ) : (
        <InbodyChart records={rows} />
      )}
    </section>
  )
}
