import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { Panel } from './ui'

const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6)

const dm = (s?: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '')

interface HeatData { total_checkins: number; heatmap: number[][]; week_start?: string; week_end?: string }

export function CheckinHeatmap({ branchId }: { branchId?: string }) {
  const [d, setD] = useState<HeatData | null>(null)
  const [ago, setAgo] = useState(0)
  useEffect(() => {
    api.get<{ data: HeatData }>('/reports/checkin-heatmap', { params: { branch_id: branchId, weeks_ago: ago } }).then((r) => setD(r.data.data)).catch(() => setD(null))
  }, [branchId, ago])

  const rows = d?.heatmap ?? DAYS.map(() => HOURS.map(() => 0))
  const max = Math.max(1, ...rows.flat())
  return (
    <div className="hm-wrap"><Panel title="Bản đồ nhiệt check-in" note={<div className="hm-nav"><button type="button" className="btn btn-sm" aria-label="Tuần trước" onClick={() => setAgo(ago + 1)}>‹</button><span className="hm-nav-l">{ago === 0 ? 'Tuần này' : ago === 1 ? 'Tuần trước' : `${dm(d?.week_start)} - ${dm(d?.week_end)}`}</span><button type="button" className="btn btn-sm" aria-label="Tuần sau" disabled={ago === 0} onClick={() => setAgo(ago - 1)}>›</button></div>}>
      <div className="hm" role="img" aria-label="Bản đồ nhiệt check-in theo thứ và giờ">
        <div className="hm-row hm-head">
          <span />
          {HOURS.map((h) => <span key={h} className="hm-h">{h}</span>)}
        </div>
        {rows.map((r, di) => (
          <div key={DAYS[di]} className="hm-row">
            <span className="hm-d">{DAYS[di]}</span>
            {HOURS.map((h) => {
              const v = r[h] ?? 0
              return <i key={h} className="hm-c" title={`${DAYS[di]}, ${h}h: ${v} lượt`} style={{ background: `color-mix(in srgb, var(--brand) ${v ? Math.max(14, Math.round((v / max) * 100)) : 0}%, #fffaf0)` }}>{v || ''}</i>
            })}
          </div>
        ))}
      </div>
      <p className="hint-muted hm-foot">{dm(d?.week_start)} - {dm(d?.week_end)}: {d?.total_checkins ?? 0} lượt, ô càng đậm càng đông</p>
    </Panel></div>
  )
}
