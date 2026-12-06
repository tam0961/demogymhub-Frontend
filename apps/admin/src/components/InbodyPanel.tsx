import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDate } from '../lib/format'
import { changeText, trendLines, type TrendKey } from '../lib/inbody'
import { folderSupported, getSavedDir, scanInbodyDir } from '../lib/inbodyFolder'
import { usePermission } from '../context/usePermission'
import { Button, useToast } from './ui'
import { Modal } from './Modal'
import { MealPlanFormModal, MealPlanViewModal, MealSheet, emailSheet, type MealPlan, type MealPrefill } from './MealPlanPanel'
import type { InbodyRecord, ListResp } from '../types'

const SERIES: { key: TrendKey; label: string; unit: string; color: string }[] = [
  { key: 'weight', label: 'Cân nặng', unit: 'kg', color: 'var(--c1)' },
  { key: 'body_fat', label: 'Mỡ cơ thể', unit: '%', color: 'var(--c2)' },
  { key: 'muscle', label: 'Khối lượng cơ', unit: 'kg', color: 'var(--c3)' },
]

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })

function InbodyChart({ records }: { records: InbodyRecord[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [cw, setCw] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setCw(el.clientWidth))
    ro.observe(el)
    setCw(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const narrow = cw > 0 && cw < 600
  const W = narrow ? Math.max(cw, 240) : 1000
  const H = narrow ? 270 : 300
  const PAD = narrow ? 26 : 40
  const VAL = narrow ? 15 : 12
  const BOT = narrow ? 58 : 30
  const DATE = narrow ? 12 : 12
  const lines = trendLines(records, W, H - BOT, PAD)
  const dates = lines[0].points
  const step = Math.max(1, Math.ceil(dates.length / (narrow ? 4 : 8)))
  const labelY = lines.map(() => [] as number[])
  dates.forEach((_, i) => {
    const order = lines.map((l, li) => ({ li, y: l.points[i].y })).sort((p, q) => p.y - q.y || p.li - q.li)
    let prev = 0
    order.forEach((o, k) => {
      const y = k === 0 ? o.y - VAL * 0.75 : Math.max(o.y + VAL * 1.4, prev + VAL * 1.25)
      labelY[o.li][i] = y
      prev = y
    })
  })
  return (
    <div className="inbody-chart" ref={box}>
      <div style={{ display: 'flex', gap: narrow ? 12 : 20, flexWrap: 'wrap', marginBottom: 6, fontSize: narrow ? 12 : undefined }}>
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
        <line x1={PAD} x2={W - PAD} y1={H - BOT} y2={H - BOT} stroke="var(--line)" />
        {lines.map((l, li) => {
          const s = SERIES.find((x) => x.key === l.key)!
          return (
            <g key={l.key}>
              {l.points.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" points={l.points.map((p) => `${p.x},${p.y}`).join(' ')} />}
              {l.points.map((p, i) => (
                <g key={p.date + i}>
                  <circle cx={p.x} cy={p.y} r={4} fill={s.color}><title>{`${s.label} ${p.value} ${s.unit}, ${fmtDate(p.date)}${p.at ? ' ' + hhmm(p.at) : ''}`}</title></circle>
                  <text x={p.x} y={labelY[li][i]} textAnchor="middle" fontSize={VAL} fontWeight={700} fill={s.color === 'var(--c1)' ? 'var(--brand-deep)' : s.color}>{p.value}</text>
                </g>
              ))}
            </g>
          )
        })}
        {dates.map((p, i) => (i % step === 0 || i === dates.length - 1) && (
          <text key={p.date + i} x={p.x} y={H - 8} textAnchor="middle" fontSize={DATE} fill="var(--muted)">{fmtDate(p.date).slice(0, 5)}{p.at ? ` ${hhmm(p.at)}` : ''}</text>
        ))}
      </svg>
    </div>
  )
}

const MONTHS_SHOWN = 6
const sinceDate = () => { const d = new Date(); d.setMonth(d.getMonth() - MONTHS_SHOWN); return d.toISOString().slice(0, 10) }

interface Props {
  memberId: string
  inbodyPath?: string
  mealBase?: string
  name?: string
  canCreatePlan?: boolean
  canEditPlan?: boolean
  showUpdate?: boolean
}

export function InbodyPanel({ memberId, inbodyPath, mealBase, name = '', canCreatePlan = false, canEditPlan = false, showUpdate }: Props) {
  const { can } = usePermission()
  const toast = useToast()
  const [syncing, setSyncing] = useState(false)
  const [rows, setRows] = useState<InbodyRecord[]>([])
  const [plans, setPlans] = useState<MealPlan[]>([])
  const [prefill, setPrefill] = useState<MealPrefill | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState<{ record: InbodyRecord; plan?: MealPlan } | null>(null)
  const [viewing, setViewing] = useState<{ plan: MealPlan; on: string; rec: InbodyRecord } | null>(null)
  const [mailing, setMailing] = useState<MealPlan | null>(null)
  const [confirmMail, setConfirmMail] = useState<{ plan: MealPlan; on: string } | null>(null)
  useEffect(() => {
    if (!mailing || !mealBase) return
    const t = setTimeout(() => {
      emailSheet(mealBase, name).then(() => toast('Đã gửi mail cho khách')).catch((e) => toast(apiError(e).message || 'Không gửi được mail', true)).finally(() => setMailing(null))
    }, 50)
    return () => clearTimeout(t)
  }, [mailing, mealBase, name, toast])
  const path = inbodyPath ?? `/members/${memberId}/inbody`

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get<ListResp<InbodyRecord>>(path)
      setRows(data.data)
      if (mealBase) {
        const m = await api.get<{ data: MealPlan[]; meta: { prefill: MealPrefill } }>(mealBase)
        setPlans(m.data.data)
        setPrefill(m.data.meta.prefill)
      }
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [path, mealBase])
  useEffect(() => { load() }, [load])

  const update = async () => {
    setSyncing(true)
    try {
      const dir = folderSupported() ? await getSavedDir() : undefined
      if (!dir) { toast('Chưa chọn thư mục máy InBody. Vào Thiết lập, Thiết bị để chọn.', true); return }
      const out = await scanInbodyDir(dir, false)
      toast([out.imported ? `Đã nhập ${out.imported} lần đo mới` : 'Không có lần đo mới', out.birth_filled ? `bổ sung năm sinh ${out.birth_filled} hội viên` : ''].filter(Boolean).join(', '))
      await load()
    } catch (e) {
      toast(e instanceof Error && !('response' in e) ? e.message : apiError(e).message, true)
    } finally {
      setSyncing(false)
    }
  }
  const since = sinceDate()
  const recent = rows.filter((r) => r.measured_on >= since)
  const planOf = (id: string) => plans.find((p) => p.inbody_id === id)
  const canUpdate = showUpdate ?? can('inbody.create')

  return (
    <section aria-label="InBody">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, margin: '0 0 10px' }}>
        <h3 className="prof-sec" style={{ margin: 0 }}>Chỉ số InBody <span className="cell-sub">6 tháng gần nhất</span></h3>
        {canUpdate && <Button small variant="primary" disabled={syncing} onClick={update}>{syncing ? 'Đang cập nhật...' : 'Cập nhật'}</Button>}
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? <div className="hint-muted">Đang tải...</div> : rows.length === 0 ? (
        <div className="hint-muted">Chưa có lần đo InBody. Kết quả được nhập từ file CSV của máy InBody.</div>
      ) : (
        <>
          {recent.length === 0 ? <div className="hint-muted">Không có lần đo nào trong 6 tháng gần nhất.</div> : <InbodyChart records={recent} />}
          {mealBase && (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="table" aria-label="Danh sách meal plan">
                <thead><tr><th style={{ width: 60 }}>STT</th><th>Ngày InBody</th><th>Meal plan</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => {
                    const p = planOf(r.id)
                    return (
                      <tr key={r.id}>
                        <td>{i + 1}</td>
                        <td>{fmtDate(r.measured_on)}{r.measured_at ? ` ${hhmm(r.measured_at)}` : ''}</td>
                        <td>
                          {p ? <span style={{ display: 'inline-flex', gap: 6 }}><Button small onClick={() => setViewing({ plan: p, on: r.measured_on, rec: r })}>Xem</Button>{canEditPlan && <Button small onClick={() => setForm({ record: r, plan: p })}>Sửa</Button>}<Button small disabled={!!mailing} onClick={() => setConfirmMail({ plan: p, on: r.measured_on })}>{mailing?.id === p.id ? 'Đang gửi...' : 'Gửi mail'}</Button></span>
                            : canCreatePlan ? <Button small variant="primary" onClick={() => setForm({ record: r })}>Tạo</Button>
                            : <span className="cell-sub">Chưa có</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {confirmMail && (
        <Modal
          title="Gửi mail meal plan"
          onClose={() => setConfirmMail(null)}
          footer={<><Button onClick={() => setConfirmMail(null)}>Hủy</Button><Button variant="primary" onClick={() => { setMailing(confirmMail.plan); setConfirmMail(null) }}>Gửi mail</Button></>}
        >
          <p>Gửi bảng dinh dưỡng của {name}, InBody ngày {fmtDate(confirmMail.on)}, tới email của khách (file PDF đính kèm)?</p>
        </Modal>
      )}
      {mailing && <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0, width: 794 }}><MealSheet name={name} inputs={mailing.inputs} result={mailing.result} at={mailing.created_at} /></div>}
      {form && mealBase && <MealPlanFormModal base={mealBase} name={name} record={form.record} plan={form.plan} prefill={prefill} onClose={() => setForm(null)} onSaved={() => { setForm(null); setViewing(null); void load() }} />}
      {viewing && <MealPlanViewModal name={name} plan={viewing.plan} measuredOn={viewing.on} canEdit={canEditPlan} onEdit={() => { setForm({ record: viewing.rec, plan: viewing.plan }); setViewing(null) }} onClose={() => setViewing(null)} />}
    </section>
  )
}
