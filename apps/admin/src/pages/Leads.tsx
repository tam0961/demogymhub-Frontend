import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { LEAD_STATUS, PHAN_HOI, leadErrorText, needPt, noteText, withNote } from '../lib/leads'
import { fmtDateTime } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { usePermission } from '../context/usePermission'
import { Modal } from '../components/Modal'
import { DateRangePicker, type DateRange } from '../components/DateRangePicker'
import { Button, DataTable, Field, Input, Kpi, KpiRow, Panel, Select, Textarea, useToast, type Column } from '../components/ui'
import type { Branch, Lead, LeadStatus, ListResp } from '../types'
import { makeMatcher } from '../lib/search'

type Tab = 'all' | LeadStatus
const TABS: { value: Tab; label: string }[] = [{ value: 'all', label: 'Tất cả' }, ...(Object.keys(LEAD_STATUS) as LeadStatus[]).map((s) => ({ value: s as Tab, label: LEAD_STATUS[s].label }))]
type FilterKey = 'source' | 'reg_type' | 'pt_name' | 'outcome' | 'call_response'
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'source', label: 'Nguồn' }, { key: 'reg_type', label: 'Nhánh ĐK' }, { key: 'pt_name', label: 'PT tư vấn' }, { key: 'outcome', label: 'Tình trạng' }, { key: 'call_response', label: 'Phản hồi sau gọi' },
]
const STAT_COLS = Object.keys(LEAD_STATUS) as LeadStatus[]

function LeadStats({ rows }: { rows: Lead[] }) {
  const n = (st: LeadStatus) => rows.filter((l) => l.status === st).length
  return (
    <Panel title="Thống kê" note={`${rows.length} khách`} className="lead-stats">
      <KpiRow>
        <Kpi value={rows.length} label="Tổng khách" />
        {STAT_COLS.map((st) => <Kpi key={st} value={n(st)} label={LEAD_STATUS[st].label} />)}
        <Kpi value={rows.length ? `${((n('converted') / rows.length) * 100).toFixed(1)}%` : '-'} label="Tỷ lệ chốt" />
      </KpiRow>
    </Panel>
  )
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('sv-SE')
const inRange = (iso: string, from: string, to: string) => (!from || dayOf(iso) >= from) && (!to || dayOf(iso) <= to)
const EDITABLE: LeadStatus[] = ['new', 'contacted', 'trial_booked', 'lost']

function NoteCell({ lead, onSave }: { lead: Lead; onSave: (l: Lead, note: string) => void }) {
  const [v, setV] = useState(noteText(lead.note))
  useEffect(() => { setV(noteText(lead.note)) }, [lead.note])
  const commit = () => { if (v.trim() !== noteText(lead.note)) onSave(lead, withNote(lead.note, v)) }
  return (
    <span onClick={(e) => e.stopPropagation()}>
      <input className="input lead-note" aria-label={`Ghi chú ${lead.name}`} maxLength={500} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    </span>
  )
}

export function leadColumns(actions: { canEdit: boolean; onResponse?: (l: Lead, v: string | null) => void; onNote?: (l: Lead, note: string) => void; pts?: { id: string; name: string }[] }, _branchOf?: (l: Lead) => Branch | undefined): Column<Lead>[] {
  const ptName = (l: Lead) => actions.pts?.find((p) => p.id === l.assigned_to)?.name || l.pt_name || ''
  return [
    { key: 'created', header: 'Giờ đăng ký', sortValue: (l) => l.created_at, render: (l) => fmtDateTime(l.created_at) },
    { key: 'name', header: 'Tên khách', sortValue: (l) => l.name, render: (l) => <span className="cell-main">{l.name}</span> },
    { key: 'phone', header: 'SĐT', sortValue: (l) => l.phone, render: (l) => l.phone },
    { key: 'interest', header: 'Gói quan tâm', sortValue: (l) => l.interest ?? '', render: (l) => l.interest || '-' },
    { key: 'need_pt', header: 'Cần PT tư vấn', sortValue: needPt, render: (l) => needPt(l) || '-' },
    { key: 'assignee', header: 'Chia lead PT', sortValue: (l) => (needPt(l) === 'Có' ? ptName(l) : ''), render: (l) => (needPt(l) === 'Có' ? ptName(l) || '-' : '') },
    {
      key: 'call_response', header: 'Phản hồi PT', sortValue: (l) => l.call_response ?? '',
      render: (l) => (actions.canEdit && actions.onResponse ? (
        <span onClick={(e) => e.stopPropagation()}>
          <Select aria-label={`Phản hồi PT ${l.name}`} value={l.call_response ?? ''} onChange={(e) => actions.onResponse!(l, e.target.value || null)}>
            <option value="">-</option>
            {l.call_response && !PHAN_HOI.includes(l.call_response) && <option value={l.call_response}>{l.call_response}</option>}
            {PHAN_HOI.map((r) => <option key={r} value={r}>{r}</option>)}
          </Select>
        </span>
      ) : (l.call_response || '-')),
    },
    { key: 'note', header: 'Ghi chú', sortValue: (l) => noteText(l.note), render: (l) => (actions.canEdit && actions.onNote ? <NoteCell lead={l} onSave={actions.onNote} /> : (noteText(l.note) || '-')) },
  ]
}

export default function Leads() {
  const { branchId } = useBranch()
  const { can } = usePermission()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('all')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Lead | 'new' | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const all: Lead[] = []
      for (let page = 1; ; page++) {
        const { data } = await api.get<ListResp<Lead>>('/leads', { params: { limit: 200, page, branch_id: branchId ?? undefined } })
        all.push(...data.data)
        if (all.length >= data.meta.total || data.data.length === 0) break
      }
      setRows(all)
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [branchId])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden) return
      try {
        const { data } = await api.get<ListResp<Lead>>('/leads', { params: { limit: 50, page: 1, branch_id: branchId ?? undefined } })
        setRows((cur) => {
          const fresh = new Map(data.data.map((l) => [l.id, l]))
          const known = new Set(cur.map((l) => l.id))
          return [...data.data.filter((l) => !known.has(l.id)), ...cur.map((l) => fresh.get(l.id) ?? l)]
        })
      } catch { /* keep the current list */ }
    }, 10000)
    return () => clearInterval(t)
  }, [branchId])

  const [fl, setFl] = useState<Record<FilterKey, string>>({ source: '', reg_type: '', pt_name: '', outcome: '', call_response: '' })
  const [range, setRange] = useState<DateRange>({ from: '', to: '' })
  const [showFilter, setShowFilter] = useState(false)
  const activeFilters = FILTERS.filter((f) => fl[f.key]).length + (tab !== 'all' ? 1 : 0)
  const opts = useMemo(() => {
    const o = {} as Record<FilterKey, string[]>
    for (const f of FILTERS) o[f.key] = [...new Set(rows.map((l) => (l[f.key] ?? '').trim()).filter(Boolean))].sort()
    return o
  }, [rows])
  const filtered = useMemo(() => {
    const k = q.trim()
    const match = makeMatcher(k)
    return rows.filter((l) => (tab === 'all' || l.status === tab) && FILTERS.every((f) => !fl[f.key] || (l[f.key] ?? '').trim() === fl[f.key]) && (!k || match([l.name], [l.phone])) && inRange(l.created_at, range.from, range.to))
  }, [rows, tab, q, fl, range])
  const [pts, setPts] = useState<{ id: string; name: string }[]>([])
  useEffect(() => {
    api.get<{ data: { id: string; name: string }[] }>('/contracts/pt-staff', { params: { branch_id: branchId ?? undefined } }).then((r) => setPts(r.data.data)).catch(() => setPts([]))
  }, [branchId])
  const respond = useCallback(async (l: Lead, v: string | null) => {
    try {
      await api.patch(`/leads/${l.id}`, { call_response: v })
      setRows((x) => x.map((r) => (r.id === l.id ? { ...r, call_response: v } : r)))
    } catch (e) {
      toast(apiError(e).message, true)
    }
  }, [toast])
  const saveNote = useCallback(async (l: Lead, note: string) => {
    try {
      await api.patch(`/leads/${l.id}`, { note })
      setRows((x) => x.map((r) => (r.id === l.id ? { ...r, note } : r)))
    } catch (e) {
      toast(apiError(e).message, true)
    }
  }, [toast])
  const columns = useMemo(
    () => leadColumns({ canEdit: can('leads.update'), onResponse: respond, onNote: saveNote, pts }),
    [can, pts, respond, saveNote],
  )

  return (
    <>
      <div className="page-head members-head">
        <h1>Khách tiềm năng</h1>
        <div className="members-filters">
          <input className="input" type="search" placeholder="Tìm tên, SĐT" aria-label="Tìm khách tiềm năng" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button onClick={() => setShowFilter(true)}>{activeFilters ? `Bộ lọc (${activeFilters})` : 'Bộ lọc'}</Button>
        </div>
        <div className="page-action" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="hint-muted">{filtered.length} khách</span>
          <DateRangePicker value={range} onChange={setRange} />
          {can('leads.create') && <Button variant="primary" onClick={() => setEditing('new')}>Thêm khách</Button>}
        </div>
      </div>
      <LeadStats rows={filtered} />
      <div className="card">
        <DataTable columns={columns} rows={filtered} rowKey={(l) => l.id} loading={loading} error={error} emptyText="Chưa có khách tiềm năng" itemLabel="khách" rowClassName={(l) => (needPt(l) === 'Có' ? 'lead-need-pt' : '')} />
      </div>
      {showFilter && (
        <Modal
          title="Bộ lọc"
          onClose={() => setShowFilter(false)}
          footer={<><Button onClick={() => { setTab('all'); setFl({ source: '', reg_type: '', pt_name: '', outcome: '', call_response: '' }) }}>Xóa lọc</Button><Button variant="primary" onClick={() => setShowFilter(false)}>Xong</Button></>}
        >
          <div className="form-grid">
            <Field label="Trạng thái" htmlFor="f-status">
              <Select id="f-status" value={tab} onChange={(e) => setTab(e.target.value as Tab)}>
                {TABS.map((t) => <option key={t.value} value={t.value}>{t.value === 'all' ? 'Tất cả' : t.label}</option>)}
              </Select>
            </Field>
            {FILTERS.map((f) => (
              <Field key={f.key} label={f.label} htmlFor={`f-${f.key}`}>
                <Select id={`f-${f.key}`} value={fl[f.key]} onChange={(e) => setFl((x) => ({ ...x, [f.key]: e.target.value }))}>
                  <option value="">Tất cả</option>
                  {opts[f.key].map((v) => <option key={v} value={v}>{v}</option>)}
                </Select>
              </Field>
            ))}
          </div>
        </Modal>
      )}
      {editing && (
        <LeadModal lead={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Đã lưu'); load() }} />
      )}
    </>
  )
}

export function LeadModal({ lead, onClose, onSaved }: { lead: Lead | null; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const branches = user?.branches ?? []
  const [f, setF] = useState({
    name: lead?.name ?? '',
    phone: lead?.phone ?? '',
    email: lead?.email ?? '',
    source: lead?.source ?? '',
    interest: lead?.interest ?? '',
    note: lead?.note ?? '',
    status: lead?.status ?? ('new' as LeadStatus),
    branch_id: lead?.branch_id ?? branchId ?? branches[0]?.id ?? '',
  })
  const [err, setErr] = useState<{ form?: string }>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const locked = lead?.status === 'converted'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr({})
    const common = { name: f.name, phone: f.phone, email: f.email || null, source: f.source || null, interest: f.interest || null, note: f.note || null }
    try {
      if (lead) {
        await api.patch(`/leads/${lead.id}`, common)
        if (!locked && f.status !== lead.status) await api.post(`/leads/${lead.id}/status`, { status: f.status })
      } else {
        const r = await api.post('/leads', { ...common, branch_id: f.branch_id })
        if (f.status !== 'new') await api.post(`/leads/${r.data.data.id}/status`, { status: f.status })
      }
      onSaved()
    } catch (x) {
      setErr(leadErrorText(apiError(x)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={lead ? 'Sửa khách tiềm năng' : 'Thêm khách tiềm năng'}
      onClose={onClose}
      footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" type="submit" form="lead-form" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu'}</Button></>}
    >
      <form id="lead-form" className="form-grid" onSubmit={submit}>
        {err.form && <div className="form-error full" role="alert">{err.form}</div>}
        <Field label="Họ tên" htmlFor="l-name" full><Input id="l-name" required value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Số điện thoại" htmlFor="l-phone"><Input id="l-phone" type="tel" inputMode="tel" required value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Email" htmlFor="l-email"><Input id="l-email" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Nguồn" htmlFor="l-source"><Input id="l-source" placeholder="Facebook, Zalo, giới thiệu..." value={f.source} onChange={(e) => set('source', e.target.value)} /></Field>
        <Field label="Gói quan tâm" htmlFor="l-interest"><Input id="l-interest" maxLength={100} placeholder="PT 1:1 - 20 buổi, Member 3 tháng..." value={f.interest} onChange={(e) => set('interest', e.target.value)} /></Field>
        <Field label="Trạng thái" htmlFor="l-status">
          <Select id="l-status" disabled={locked} value={f.status} onChange={(e) => set('status', e.target.value as LeadStatus)}>
            {(locked ? (['converted'] as LeadStatus[]) : EDITABLE).map((s) => <option key={s} value={s}>{LEAD_STATUS[s].label}</option>)}
          </Select>
        </Field>
        {!lead && (
          <Field label="Chi nhánh" htmlFor="l-branch">
            <Select id="l-branch" required value={f.branch_id} onChange={(e) => set('branch_id', e.target.value)}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Ghi chú" htmlFor="l-note" full><Textarea id="l-note" rows={3} value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
      </form>
    </Modal>
  )
}
