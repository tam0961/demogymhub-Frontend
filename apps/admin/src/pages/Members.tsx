import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { fetchAll } from '../lib/fetchAll'
import { apiError } from '../lib/errors'
import { nameLines } from '../lib/nameLines'
import { GENDER_LABEL, METHOD_LABEL, downloadBlob, dobFromYear, validBirthYear, yearOfDob, fmtDate, fmtDateTime, fmtMoney, daysLeftText, memberStatus, toCSV, CONTRACT_STATUS, PT_REASON } from '../lib/format'
import { hasHsd } from '../lib/pt'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { RequirePermission, usePermission } from '../context/usePermission'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/Dialogs'
import { PayModal } from '../components/PayModal'
import { ContractLink } from '../components/EntityLinks'
import { PackageNameOptions } from '../components/PackageOptions'
import { FaceModal, type FaceResult } from '../components/FaceModal'
import type { ProcessedPhoto } from '../lib/photo'
import { MemberAvatar } from '../components/MemberAvatar'
import { InbodyPanel } from '../components/InbodyPanel'
import { FaceJobsLine, useFaceJobs } from '../components/FaceDeviceSend'
import { BranchTag, Button, Chip, DataTable, Field, Icon, Input, Segmented, Select, Tabs, useToast, type Column } from '../components/ui'
import type { Branch, CheckinItem, Contract, Gender, ListResp, Me, Member, MemberStatus, Payment, PtEligibility } from '../types'

const STATUS_OPTIONS = ['Còn hạn', 'Sắp hết hạn', 'Đã gia hạn', 'Hết hạn', 'Bảo lưu', 'Chưa bắt đầu', 'Chưa kích hoạt', 'Chờ ký', 'Đã hủy']

export const nextPackageNote = (n: { package_name: string; start_date: string | null } | null | undefined) => (n ? `Gói mới ${n.package_name}${n.start_date ? ` - bắt đầu ${fmtDate(n.start_date)}` : ''}` : '')

export function statusOf(m: Member) {
  if (m.current_contract?.next_start_date) return { label: 'Chưa bắt đầu', tone: 'warn' as const }
  if (m.current_contract !== undefined) return memberStatus(m.current_contract)
  if (m.status === 'active') return { label: 'Còn hạn', tone: 'ok' as const }
  if (m.status === 'expired') return { label: 'Hết hạn', tone: 'bad' as const }
  return { label: 'Bảo lưu', tone: 'neutral' as const }
}

export const showBranchColumn = (user: Pick<Me, 'branches'> | null | undefined, branchId: string | null) => !branchId && (user?.branches.length ?? 0) > 1


export function PtCell({ m }: { m: Member }) {
  const pt = m.pt_contract
  if (!pt) return <span className="hint-muted">-</span>
  return (
    <div className="pt-cell">
      <div className="cell-main">{pt.package_name}</div>
      <div className="cell-sub">{pt.sessions_left ?? 0}/{pt.sessions_total ?? 0} buổi</div>
      {!hasHsd(pt.package_category) && pt.end_date && pt.end_date !== m.current_contract?.end_date && <div className="cell-sub">Dùng đến {fmtDate(pt.end_date)}</div>}
    </div>
  )
}

export function HsdCell({ m }: { m: Member }) {
  const pt = m.pt_contract
  if (!pt || !hasHsd(pt.package_category)) return <span className="hint-muted">-</span>
  return (
    <div className="cell-sub">
      HSD {pt.usage_deadline ? fmtDate(pt.usage_deadline) : 'không giới hạn'} {pt.usage_valid ? <Chip tone="ok">Còn HSD</Chip> : <Chip tone="bad">Quá HSD</Chip>}
    </div>
  )
}

export function memberColumns(showBranch: boolean, branchOf: (m: Member) => Branch | undefined): Column<Member>[] {
  const cols: Column<Member>[] = [
    { key: 'code', className: 'mb-code', header: 'Mã HV', sortValue: (m) => m.code, render: (m) => <><div className="cell-main">{m.code}</div>{m.face_id && <div className="cell-sub">{m.face_id}</div>}</> },
    {
      key: 'name', className: 'mb-name', header: 'Họ và tên', sortValue: (m) => m.name,
      render: (m) => (
        <div className="cell-person">
          <MemberAvatar member={m} size={40} />
          <div><div className="cell-main">{nameLines(m.name)}</div>{m.gender && <div className="cell-sub">{GENDER_LABEL[m.gender]}</div>}</div>
        </div>
      ),
    },
    { key: 'phone', className: 'mb-phone', header: 'Số điện thoại', sortValue: (m) => m.phone, render: (m) => m.phone },
    { key: 'status', className: 'mb-status', header: 'Trạng thái', sortValue: (m) => statusOf(m).label, render: (m) => { const s = statusOf(m); return <><Chip tone={s.tone}>{s.label}</Chip>{s.label === 'Sắp hết hạn' && m.current_contract?.next_package && <div className="cell-sub">{nextPackageNote(m.current_contract.next_package)}</div>}</> } },
  ]
  if (showBranch) cols.push({ key: 'branch', header: 'Chi nhánh', sortValue: (m) => branchOf(m)?.name, render: (m) => <BranchTag branch={branchOf(m)} /> })
  cols.push(
    {
      key: 'pkg', className: 'mb-pkg', header: 'Gói tập', sortValue: (m) => m.pt_contract?.package_name ?? m.current_contract?.package_name,
      render: (m) => {
        const pt = m.pt_contract
        if (pt) return <><div className="cell-main">{pt.package_name}</div><div className="cell-sub">{pt.sessions_left ?? 0}/{pt.sessions_total ?? 0} buổi</div></>
        return m.current_contract ? <><div className="cell-main">{m.current_contract.package_name}</div><div className="cell-sub">{m.current_contract.code}</div></> : <span className="hint-muted">-</span>
      },
    },
    { key: 'created', className: 'mb-created', header: 'Ngày đăng ký', sortValue: (m) => m.created_at, render: (m) => <><div className="cell-main">{fmtDate(m.created_at)}</div>{m.current_contract?.next_start_date && <div className="cell-sub">Bắt đầu {fmtDate(m.current_contract.next_start_date)}</div>}</> },
    {
      key: 'end', className: 'mb-end', header: 'Hết hạn', numeric: true, sortValue: (m) => m.pt_contract?.end_date ?? m.current_contract?.end_date,
      render: (m) => {
        const end = m.pt_contract ? m.pt_contract.end_date : m.current_contract?.end_date
        if (!end) return <span className="hint-muted">-</span>
        return <><div className="cell-main">{fmtDate(end)}</div><div className="cell-sub">{daysLeftText(end)}</div></>
      },
    },
    {
      key: 'hsd', className: 'mb-hsd', header: 'HSD', sortValue: (m) => (hasHsd(m.pt_contract?.package_category) ? m.pt_contract?.usage_deadline ?? '9999-12-31' : ''),
      render: (m) => {
        const pt = m.pt_contract
        if (!pt || !hasHsd(pt.package_category)) return null
        return (
          <>
            <div className="cell-main">{pt.usage_deadline ? fmtDate(pt.usage_deadline) : 'Không giới hạn'}</div>
            <div>{pt.usage_valid ? <Chip tone="ok">Còn HSD</Chip> : <Chip tone="bad">Quá HSD</Chip>}</div>
          </>
        )
      },
    },
    {
      key: 'debt', className: 'mb-debt', header: 'Công nợ', numeric: true, sortValue: (m) => m.debt_amount ?? 0,
      render: (m) => (
        <>
          <div className="cell-main">{(m.debt_amount ?? 0) > 0 ? <span className="text-bad">{fmtMoney(m.debt_amount ?? 0)}</span> : <span className="hint-muted">-</span>}</div>
          {(m.debt_amount ?? 0) > 0 && m.debt_due_date && <div className="cell-sub">TT {fmtDate(m.debt_due_date)}</div>}
        </>
      ),
    },
  )
  const order = ['code', 'name', 'phone', 'pkg', 'status', 'branch', 'created', 'end', 'hsd', 'debt']
  return cols.sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key))
}

export function membersCsvRows(rows: Member[], showBranch: boolean, branchOf: (m: Member) => Branch | undefined) {
  const head = ['Mã', 'Họ tên', 'Số điện thoại', 'Giới tính', 'Trạng thái', ...(showBranch ? ['Chi nhánh'] : []), 'Gói hiện tại', 'Mã hợp đồng', 'Ngày đăng ký', 'Hết hạn', 'Gói PT', 'Số buổi PT', 'Hết hạn gói PT', 'HSD', 'Tình trạng HSD']
  const body = rows.map((m) => {
    const pt = m.pt_contract
    return [
      m.code, m.name, m.phone, m.gender ? GENDER_LABEL[m.gender] : '', statusOf(m).label, ...(showBranch ? [branchOf(m)?.name ?? ''] : []),
      m.current_contract?.package_name ?? '', m.current_contract?.code ?? '', fmtDate(m.created_at), fmtDate(m.current_contract?.end_date),
      pt?.package_name ?? '', pt ? `${pt.sessions_left ?? 0}/${pt.sessions_total ?? 0}` : '', pt ? fmtDate(pt.end_date) : '',
      pt && hasHsd(pt.package_category) ? (pt.usage_deadline ? fmtDate(pt.usage_deadline) : 'Không giới hạn') : '', pt && hasHsd(pt.package_category) ? (pt.usage_valid ? 'Còn HSD' : 'Quá HSD') : '',
    ]
  })
  return [head, ...body]
}

export function PtEligibilityPanel({ memberId }: { memberId: string }) {
  const [data, setData] = useState<PtEligibility | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setData(null)
    setError('')
    api.get<{ data: PtEligibility }>(`/members/${memberId}/pt-eligibility`)
      .then((r) => { if (alive) setData(r.data.data) })
      .catch((e) => { if (alive) setError(apiError(e).message) })
    return () => { alive = false }
  }, [memberId])

  const cat = data?.pt_package.category
  const usesHsd = cat ? hasHsd(cat) : data?.pt_package.usage_deadline != null
  return (
    <section className="pt-elig" aria-label="Điều kiện xếp lịch PT">
      <h3 className="prof-sec">Điều kiện xếp lịch PT</h3>
      {error && <div className="form-error" role="alert">{error}</div>}
      {!data && !error && <div className="hint-muted">Đang tải...</div>}
      {data && (
        <>
          <div className={`pt-elig-verdict ${data.eligible ? 'is-ok' : 'is-bad'}`} role="status">{data.eligible ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}</div>
          {data.reasons.length > 0 && <ul className="pt-elig-reasons">{data.reasons.map((x) => <li key={x}>{PT_REASON[x] ?? x}</li>)}</ul>}
          <div className="prof-row">
            <div>
              <div>Gói member còn hạn</div>
              <div className="cell-sub">{data.member_package.contract_code ? `${data.member_package.contract_code}, hết hạn ${fmtDate(data.member_package.end_date)}` : 'Chưa có gói member'}</div>
            </div>
            <Chip tone={data.member_package.ok ? 'ok' : 'bad'}>{data.member_package.ok ? 'Đạt' : 'Không đạt'}</Chip>
          </div>
          <div className="prof-row">
            <div>
              <div>{usesHsd ? 'Gói PT còn trong hạn sử dụng' : 'Gói PT còn hạn'}</div>
              <div className="cell-sub">
                {data.pt_package.contract_code
                  ? `${data.pt_package.contract_code}, ${usesHsd ? `hạn sử dụng ${data.pt_package.usage_deadline ? `đến ${fmtDate(data.pt_package.usage_deadline)}` : 'không giới hạn'}` : `hết hạn ${fmtDate(data.pt_package.end_date)}`}, còn ${data.pt_package.sessions_left ?? 0} buổi`
                  : 'Chưa có gói PT'}
              </div>
            </div>
            <Chip tone={data.pt_package.ok ? 'ok' : 'bad'}>{data.pt_package.ok ? 'Đạt' : 'Không đạt'}</Chip>
          </div>
          <p className="hint-muted">Khách vẫn check-in vào phòng tập theo gói member; điều kiện này chỉ áp dụng khi PT gán khách và hoàn thành buổi.</p>
        </>
      )}
    </section>
  )
}

interface MemberFilters {
  pkg: string; kind: string; regFrom: string; regTo: string; endFrom: string; endTo: string
  gender: string; debt: string; face: string; photo: string
}
const NO_FILTERS: MemberFilters = { pkg: '', kind: '', regFrom: '', regTo: '', endFrom: '', endTo: '', gender: '', debt: '', face: '', photo: '' }

function applyMemberFilters(rows: Member[], f: MemberFilters): Member[] {
  return rows.filter((m) => {
    const reg = m.created_at.slice(0, 10)
    const end = m.current_contract?.end_date?.slice(0, 10) ?? ''
    if (f.pkg && m.current_contract?.package_name !== f.pkg) return false
    if (f.kind === 'member' && !(m.current_contract && !m.pt_contract)) return false
    if (f.kind && f.kind !== 'member' && m.pt_contract?.package_category !== f.kind) return false
    if (f.regFrom && reg < f.regFrom) return false
    if (f.regTo && reg > f.regTo) return false
    if (f.endFrom && (!end || end < f.endFrom)) return false
    if (f.endTo && (!end || end > f.endTo)) return false
    if (f.gender && m.gender !== f.gender) return false
    if (f.debt === 'yes' && !((m.debt_amount ?? 0) > 0)) return false
    if (f.debt === 'no' && (m.debt_amount ?? 0) > 0) return false
    if (f.face === 'yes' && !m.face_id) return false
    if (f.face === 'no' && m.face_id) return false
    if (f.photo === 'yes' && !m.has_photo) return false
    if (f.photo === 'no' && m.has_photo) return false
    return true
  })
}

function MemberFilterModal({ value, packages, onApply, onClose }: { value: MemberFilters; packages: string[]; onApply: (f: MemberFilters) => void; onClose: () => void }) {
  const { branchId } = useBranch()
  const [f, setF] = useState<MemberFilters>(value)
  const set = (k: keyof MemberFilters) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const yn = (id: string, k: keyof MemberFilters, yes: string, no: string) => (
    <Select id={id} value={f[k]} onChange={set(k)}>
      <option value="">Tất cả</option>
      <option value="yes">{yes}</option>
      <option value="no">{no}</option>
    </Select>
  )
  return (
    <Modal
      title="Bộ lọc hội viên"
      onClose={onClose}
      footer={<><Button onClick={() => { setF(NO_FILTERS); onApply(NO_FILTERS) }}>Xóa bộ lọc</Button><Button variant="primary" onClick={() => onApply(f)}>Áp dụng</Button></>}
    >
      <p className="hint-muted" style={{ marginBottom: 12 }}>Chọn điều kiện rồi bấm Áp dụng. Bộ lọc dùng chung với ô tìm kiếm và ô trạng thái.</p>
      <div className="form-grid">
        <Field label="Gói hiện tại" htmlFor="mf-pkg">
          <Select id="mf-pkg" value={f.pkg} onChange={set('pkg')}>
            <option value="">Tất cả gói</option>
            <PackageNameOptions names={packages} branchId={branchId} />
          </Select>
        </Field>
        <Field label="Loại gói" htmlFor="mf-kind">
          <Select id="mf-kind" value={f.kind} onChange={set('kind')}>
            <option value="">Tất cả</option>
            <option value="member">Chỉ gói member</option>
            <option value="pt_1on1">Có gói PT 1-1</option>
            <option value="pt_1on2">Có gói PT 1-2</option>
            <option value="pt_group">Có gói PT nhóm</option>
          </Select>
        </Field>
        <Field label="Đăng ký từ ngày" htmlFor="mf-rf"><Input id="mf-rf" type="date" value={f.regFrom} onChange={set('regFrom')} /></Field>
        <Field label="Đăng ký đến ngày" htmlFor="mf-rt"><Input id="mf-rt" type="date" value={f.regTo} onChange={set('regTo')} /></Field>
        <Field label="Hết hạn từ ngày" htmlFor="mf-ef"><Input id="mf-ef" type="date" value={f.endFrom} onChange={set('endFrom')} /></Field>
        <Field label="Hết hạn đến ngày" htmlFor="mf-et"><Input id="mf-et" type="date" value={f.endTo} onChange={set('endTo')} /></Field>
        <Field label="Giới tính" htmlFor="mf-gender">
          <Segmented<string> fill ariaLabel="Giới tính" value={f.gender} options={[{ value: '', label: 'Tất cả' }, { value: 'male', label: 'Nam' }, { value: 'female', label: 'Nữ' }]} onChange={(v) => setF((x) => ({ ...x, gender: v }))} />
        </Field>
        <Field label="Công nợ" htmlFor="mf-debt">{yn('mf-debt', 'debt', 'Có công nợ', 'Không nợ')}</Field>
        <Field label="Face ID" htmlFor="mf-face">{yn('mf-face', 'face', 'Đã đăng ký', 'Chưa đăng ký')}</Field>
        <Field label="Ảnh hội viên" htmlFor="mf-photo">{yn('mf-photo', 'photo', 'Có ảnh', 'Chưa có ảnh')}</Field>
      </div>
    </Modal>
  )
}

export default function Members() {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const { can } = usePermission()
  const toast = useToast()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const urlQ = params.get('q') ?? ''
  const [q, setQ] = useState(urlQ)
  const [status, setStatus] = useState('')
  const [filters, setFilters] = useState<MemberFilters>(NO_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [rows, setRows] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [profile, setProfile] = useState<Member | null>(null)
  const [editing, setEditing] = useState<Member | 'new' | null>(null)

  useEffect(() => setQ(urlQ), [urlQ])

  useEffect(() => {
    const t = setTimeout(() => {
      if (q !== urlQ) setParams(q ? { q } : {}, { replace: true })
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRows(await fetchAll<Member>('/members', { q: urlQ || undefined, branch_id: branchId ?? undefined }))
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [urlQ, branchId])
  useEffect(() => {
    load()
  }, [load])

  const branchOf = useCallback((m: Member): Branch | undefined => m.branch ?? user?.branches.find((b) => b.id === m.branch_id), [user])
  const filtered = useMemo(() => applyMemberFilters(status ? rows.filter((m) => statusOf(m).label === status) : rows, filters), [rows, status, filters])
  const packageNames = useMemo(() => [...new Set(rows.flatMap((m) => (m.current_contract ? [m.current_contract.package_name] : [])))].sort(), [rows])
  const activeFilters = Object.values(filters).filter(Boolean).length

  const showBranch = showBranchColumn(user, branchId)
  const exportCsv = () => {
    downloadBlob(new Blob(['\ufeff' + toCSV(membersCsvRows(filtered, showBranch, branchOf))], { type: 'text/csv;charset=utf-8' }), 'hoi-vien.csv')
  }

  const columns = useMemo(() => memberColumns(showBranch, branchOf), [showBranch, branchOf])

  return (
    <>
      <div className="page-head members-head">
        <h1>Hội viên</h1>
        <div className="members-filters">
          <input className="input" type="search" placeholder="Tìm tên, SĐT, mã hội viên" aria-label="Tìm hội viên" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select aria-label="Lọc trạng thái" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Mọi trạng thái</option>
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Button onClick={() => setFilterOpen(true)}>Bộ lọc{activeFilters ? ` (${activeFilters})` : ''}</Button>
          {selected.length > 0 && <span className="sel-chip"><button type="button" aria-label="Bỏ chọn tất cả" onClick={() => setSelected([])}>×</button>Đã chọn {selected.length} hội viên</span>}
        </div>
        <div className="page-action">
          <span className="hint-muted">{filtered.length} hội viên</span>
          <Button onClick={exportCsv} disabled={filtered.length === 0}><Icon name="download" size={16} />Xuất CSV</Button>
          <RequirePermission permission="members.create"><Button onClick={() => setEditing('new')}>Thêm hội viên</Button></RequirePermission>
          <RequirePermission permission="contracts.create"><Button variant="primary" onClick={() => nav('/contracts/new')}>Tạo hợp đồng mới</Button></RequirePermission>
        </div>
      </div>
      <div className="card members-table">
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(m) => m.id}
          onRowClick={setProfile}
          selectable
          selected={selected}
          onSelectionChange={setSelected}
          defaultSort={undefined}
          loading={loading}
          error={error}
          emptyText="Không có hội viên phù hợp"
          itemLabel="hội viên"
        />
      </div>
      {filterOpen && <MemberFilterModal value={filters} packages={packageNames} onClose={() => setFilterOpen(false)} onApply={(f) => { setFilters(f); setFilterOpen(false) }} />}
      {profile && (
        <MemberProfile
          member={profile}
          canEdit={can('members.update')}
          onEdit={() => { setEditing(profile); setProfile(null) }}
          onUpdated={(m) => {
            setProfile((p) => (p ? { ...p, ...m, current_contract: m.current_contract ?? p.current_contract, pt_contract: m.pt_contract ?? p.pt_contract, branch: m.branch ?? p.branch } : p))
            setRows((rs) => rs.map((r) => (r.id === m.id ? { ...r, ...m, current_contract: m.current_contract ?? r.current_contract, pt_contract: m.pt_contract ?? r.pt_contract, branch: m.branch ?? r.branch } : r)))
          }}
          onClose={() => setProfile(null)}
          onDeleted={() => { setProfile(null); toast('Đã xóa hội viên'); load() }}
        />
      )}
      {editing && (
        <MemberModal
          member={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            toast('Đã lưu hội viên')
            load()
          }}
        />
      )}
    </>
  )
}

interface ProfileData { contracts: Contract[]; payments: Payment[]; checkins: CheckinItem[] }

export function MemberProfilePopup({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => void }) {
  const { can } = usePermission()
  const toast = useToast()
  const [m, setM] = useState<Member | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [rev, setRev] = useState(0)
  useEffect(() => {
    api.get<{ data: Member }>(`/members/${id}`).then((r) => setM(r.data.data)).catch((e) => setError(apiError(e).message))
  }, [id, rev])
  const close = () => { onChanged?.(); onClose() }
  if (error) return <Modal title="Hội viên" onClose={onClose} footer={<Button onClick={onClose}>Đóng</Button>}><div className="form-error" role="alert">{error}</div></Modal>
  if (!m) return null
  if (editing) return <MemberModal member={m} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); toast('Đã lưu hội viên'); setRev((k) => k + 1) }} />
  return <MemberProfile member={m} canEdit={can('members.update')} onEdit={() => setEditing(true)} onUpdated={(u) => setM((p) => (p ? { ...p, ...u } : p))} onClose={close} onDeleted={() => { toast('Đã xóa hội viên'); close() }} />
}

export function MemberProfile({ member, canEdit, onEdit, onUpdated, onClose, onDeleted }: { member: Member; canEdit: boolean; onEdit: () => void; onUpdated: (m: Member) => void; onClose: () => void; onDeleted?: () => void }) {
  const { can } = usePermission()
  const nav = useNavigate()
  const [data, setData] = useState<ProfileData | null>(null)
  const [error, setError] = useState('')
  const [faceOpen, setFaceOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [delBusy, setDelBusy] = useState(false)
  const [delErr, setDelErr] = useState('')
  const delMember = async () => {
    setDelBusy(true)
    setDelErr('')
    try {
      await api.delete(`/members/${member.id}`)
      setDelOpen(false)
      onDeleted?.()
    } catch (e) {
      const body = (e as { response?: { data?: { error?: { code?: string; contracts?: number; payments?: number } } } }).response?.data?.error
      if (body?.code === 'HAS_CONTRACTS') setDelErr(`Hội viên còn ${body.contracts ?? 0} hợp đồng${body.payments ? ` và ${body.payments} phiếu thu` : ''}. Hãy xóa hợp đồng và phiếu thu trước, rồi mới xóa được hội viên.`)
      else setDelErr(apiError(e).message)
    } finally {
      setDelBusy(false)
    }
  }
  const [payFor, setPayFor] = useState<Contract | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [tab, setTab] = useState<'info' | 'inbody'>('info')

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const contracts = can('contracts.read') ? (await api.get<ListResp<Contract>>('/contracts', { params: { member_id: member.id, page: 1, limit: 50 } })).data.data : []
        const payments = can('payments.read')
          ? (await Promise.all(contracts.slice(0, 10).map((c) => api.get<ListResp<Payment>>('/payments', { params: { contract_id: c.id, page: 1, limit: 50 } }).then((r) => r.data.data.map((p) => ({ ...p, contract: { id: c.id, code: c.code, member: { name: member.name } } })))))).flat()
          : []
        const checkins = can('checkins.read') ? (await api.get<ListResp<CheckinItem>>('/checkins', { params: { member_id: member.id, page: 1, limit: 5 } })).data.data : []
        if (alive) setData({ contracts, payments: payments.sort((a, b) => b.created_at.localeCompare(a.created_at)), checkins })
      } catch (e) {
        if (alive) setError(apiError(e).message)
      }
    })()
    return () => {
      alive = false
    }
  }, [member.id, member.name, can, reloadKey])

  const saveFace = async (r: FaceResult) => {
    let m = member
    if (r.photo) {
      m = { ...m, ...(await api.put(`/members/${member.id}/photo`, { content_type: r.photo.content_type, image_base64: r.photo.image_base64 })).data.data }
      onUpdated(m)
    }
    const nf = r.faceId || null
    if ((member.face_id ?? null) !== nf) onUpdated({ ...m, ...(await api.patch(`/members/${member.id}`, { face_id: nf })).data.data })
  }

  const faceJobs = useFaceJobs(member.id, can('members.update'))
  const pkgOf = (c: Contract) => `${c.code}, ${c.package.name}`
  return (
    <>
    <Modal
      title={`${member.name.toLocaleUpperCase('vi-VN')} | ${member.phone}`}
      size="xl"
      onClose={onClose}
      footer={
        <div className="profile-foot prof-foot-one">
          <div className="profile-foot-row" style={{ display: "none" }} />
          <div className="profile-foot-row">
            {canEdit && <Button onClick={onEdit}>Sửa thông tin</Button>}
            {canEdit && onDeleted && <Button variant="danger" onClick={() => { setDelErr(''); setDelOpen(true) }}>Xóa hội viên</Button>}
            {can('contracts.create') && <Button variant="primary" onClick={() => nav(`/contracts/new?member_id=${member.id}`)}>Tạo HĐ mới</Button>}
          </div>
        </div>
      }
    >
      <div className={`prof-grid${tab === 'info' ? ' prof-grid-3' : ''}`}>
      <aside className="prof-side">
      <div className="profile-head">
        <div className={`profile-photo${canEdit ? ' is-click' : ''}`} onClick={canEdit ? () => setFaceOpen(true) : undefined}>
          {member.has_photo || member.avatar_url ? <MemberAvatar member={member} size={320} /> : <span className="photo-empty"><Icon name="me" size={44} /><span>Thêm ảnh</span></span>}
        </div>
        <dl className="kv">
          <dt>Mã hội viên</dt><dd>{member.code}</dd>
          <dt>Điện thoại</dt><dd>{member.phone}</dd>
          <dt>Giới tính</dt><dd>{member.gender ? GENDER_LABEL[member.gender] : '-'}{member.dob ? ` (${yearOfDob(member.dob)}, ${new Date().getFullYear() - Number(yearOfDob(member.dob))} tuổi)` : ''}</dd>
          <dt>Ngày tham gia</dt><dd>{fmtDate(member.created_at)}</dd>
          {member.email && <><dt>Email</dt><dd>{member.email}</dd></>}
          <dt>Mã Face ID</dt><dd>{member.face_id || '-'}</dd>
        </dl>
      </div>
      <FaceJobsLine jobs={faceJobs.jobs} />
      </aside>
      <div className="prof-main">
      {data && data.contracts.some((c) => c.debt_amount > 0) && <div className="prof-debt" role="status">Tổng công nợ: <b>{fmtMoney(data.contracts.reduce((a, c) => a + Math.max(c.debt_amount, 0), 0))}</b></div>}
      {can('inbody.read') && <Tabs tabs={[{ value: 'info', label: 'Thông tin' }, { value: 'inbody' as const, label: 'InBody' }]} value={tab} onChange={setTab} />}
      {tab === 'inbody' && can('inbody.read') && <InbodyPanel memberId={member.id} name={member.name} mealBase={can('mealplan.read') ? `/members/${member.id}/meal-plans` : undefined} canCreatePlan={can('mealplan.create')} canEditPlan={can('mealplan.update')} />}
      {error && tab === 'info' && <div className="form-error" role="alert">{error}</div>}
      {!data && !error && tab === 'info' && <div className="hint-muted">Đang tải...</div>}
      {data && tab === 'info' && (
        <>
          <section className="cn-box">
          <h3 className="cn-box-title">Hợp đồng</h3>
          {data.contracts.length === 0 && <div className="hint-muted">Chưa có hợp đồng</div>}
          <div className="prof-contracts">
          {[...data.contracts].sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? '')).map((c) => {
            const st = memberStatus({ status: c.status, end_date: c.end_date, start_date: c.start_date })
            return (
              <div key={c.id} className="prof-row">
                <div>
                  <div><ContractLink id={c.id} onChanged={() => setReloadKey((k) => k + 1)}>{pkgOf(c)}</ContractLink></div>
                  <div className="cell-sub">{fmtDate(c.start_date)} đến {fmtDate(c.end_date)}</div>
                </div>
                <Chip tone={st.tone}>{c.status === 'active' ? st.label : CONTRACT_STATUS[c.status].label}</Chip>
              </div>
            )
          })}
          </div>
          </section>
          {can('payments.read') && (
            <section className="cn-box">
              <h3 className="cn-box-title">Lịch sử thanh toán</h3>
              {data.payments.length === 0 && <div className="hint-muted">Chưa có thanh toán</div>}
              {data.payments.slice(0, 5).map((p) => (
                <div key={p.id} className="prof-row">
                  <div>
                    <div>{fmtDate(p.created_at)}, {data.contracts.find((c) => c.id === p.contract_id)?.package.name ?? ''} ({p.contract?.code})</div>
                    <div className="cell-sub">{METHOD_LABEL[p.method]}{p.ref ? `, phiếu ${p.ref}` : ''}{p.created_by_name ? `, thu bởi ${p.created_by_name}` : ''}</div>
                  </div>
                  <div className="num">{fmtMoney(p.amount)}</div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      </div>
      {data && tab === 'info' && (
        <div className="prof-main prof-right">
          {data.contracts.some((c) => c.debt_amount > 0) && (
            <section className="cn-box">
              <h3 className="cn-box-title">Công nợ</h3>
              {data.contracts.filter((c) => c.debt_amount > 0).map((c) => {
                const owes = c.debt_amount > 0 && can('payments.create')
                const body = (
                  <>
                    <div>
                      <div>{pkgOf(c)}</div>
                      {c.last_payment_method && <div className="cell-sub">{METHOD_LABEL[c.last_payment_method]}</div>}
                    </div>
                    <div className="num">{fmtMoney(c.paid_amount)} / {fmtMoney(c.total_amount)}{c.debt_amount > 0 && <div className="cell-sub text-bad">Còn nợ {fmtMoney(c.debt_amount)}{owes ? ' · Bấm để thu nợ' : ''}</div>}</div>
                  </>
                )
                return owes
                  ? <button key={c.id} type="button" className="prof-row prof-row-click" onClick={() => setPayFor(c)}>{body}</button>
                  : <div key={c.id} className="prof-row">{body}</div>
              })}
            </section>
          )}
          {can('checkins.read') && (
            <section className="cn-box">
              <h3 className="cn-box-title">Check-in gần đây</h3>
              {data.checkins.length === 0 && <div className="hint-muted">Chưa có lượt check-in</div>}
              {data.checkins.map((c) => (
                <div key={c.id} className="prof-row">
                  <span>{fmtDateTime(c.checked_in_at ?? c.created_at)}</span>
                  <Chip tone={c.result === 'allowed' ? 'ok' : 'bad'}>{c.result === 'allowed' ? 'Cho vào' : 'Từ chối'}</Chip>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
      </div>
    </Modal>
    {payFor && <PayModal contract={payFor} onClose={() => { setPayFor(null); setReloadKey((k) => k + 1) }} onChanged={() => setReloadKey((k) => k + 1)} />}
    {faceOpen && <FaceModal member={member} initialFaceId={member.face_id ?? ''} onSave={saveFace} onSent={faceJobs.reload} onClose={() => setFaceOpen(false)} />}
    {delOpen && (
      <ConfirmDialog
        title="Xóa hội viên"
        danger
        confirmLabel="Xóa hội viên"
        busy={delBusy}
        onClose={() => setDelOpen(false)}
        message={<><p style={{ margin: 0 }}>Xóa hẳn hội viên <b>{member.name}</b> ({member.code}) khỏi hệ thống. Lịch sử check-in, buổi PT và đăng ký lớp của hội viên cũng bị xóa. Không thể hoàn tác.</p>{delErr && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{delErr}</div>}</>}
        onConfirm={delMember}
      />
    )}
    </>
  )
}

interface FormState { name: string; phone: string; email: string; gender: Gender | ''; dob: string; status: MemberStatus; branch_id: string }

export function MemberModal({ member, onClose, onSaved }: { member: Member | null; onClose: () => void; onSaved: (m?: Member) => void }) {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const branches = user?.branches ?? []
  const [f, setF] = useState<FormState>({
    name: member?.name ?? '',
    phone: member?.phone ?? '',
    email: member?.email ?? '',
    gender: member?.gender ?? '',
    dob: yearOfDob(member?.dob),
    status: member?.status ?? 'active',
    branch_id: member?.branch_id ?? branchId ?? branches[0]?.id ?? '',
  })
  const [errs, setErrs] = useState<{ phone?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const [showErr, setShowErr] = useState(false)
  const [faceOpen, setFaceOpen] = useState(false)
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null)
  const [faceId, setFaceId] = useState(member?.face_id ?? '')
  const [saved, setSaved] = useState<Member | null>(member)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }))

  const nameOk = f.name.trim().length > 0
  const phoneOk = f.phone.trim().length >= 8
  const branchOk = !!f.branch_id
  const yearOk = !f.dob.trim() || validBirthYear(f.dob)
  const missing = [nameOk, phoneOk, branchOk, yearOk].filter((x) => !x).length

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (missing > 0) {
      setShowErr(true)
      window.setTimeout(() => document.querySelector<HTMLElement>('#member-form [aria-invalid="true"]')?.focus(), 0)
      return
    }
    setBusy(true)
    setErrs({})
    const body = { ...f, email: f.email || null, gender: f.gender || null, dob: dobFromYear(f.dob, member?.dob) }
    try {
      if (member) {
        const r = await api.patch(`/members/${member.id}`, body)
        onSaved(r.data.data)
      } else {
        const r = await api.post('/members', { ...body, ...(faceId.trim() ? { face_id: faceId.trim() } : {}) })
        if (photo) {
          try { await api.put(`/members/${r.data.data.id}/photo`, { content_type: photo.content_type, image_base64: photo.image_base64 }) } catch { /* ảnh lưu sau trong hồ sơ */ }
        }
        onSaved(r.data.data)
      }
    } catch (err) {
      const a = apiError(err)
      if (a.status === 409 || a.code.includes('PHONE') || a.code.includes('DUPLICATE')) setErrs({ phone: 'Số điện thoại đã tồn tại' })
      else setErrs({ form: a.message })
    } finally {
      setBusy(false)
    }
  }

  const saveFace = async (r: { photo: ProcessedPhoto | null; faceId: string }) => {
    if (!member) {
      setPhoto(r.photo ?? photo)
      setFaceId(r.faceId)
      return
    }
    let cur = saved ?? member
    if (r.photo) cur = (await api.put(`/members/${member.id}/photo`, { content_type: r.photo.content_type, image_base64: r.photo.image_base64 })).data.data
    const nf = r.faceId || null
    if ((cur.face_id ?? null) !== nf) cur = (await api.patch(`/members/${member.id}`, { face_id: nf })).data.data
    setSaved(cur)
    setFaceId(cur.face_id ?? '')
  }

  const hasPhoto = member ? !!(saved ?? member).has_photo : !!photo
  const thumb = member
    ? <MemberAvatar member={saved ?? member} size={56} />
    : photo ? <img className="avatar" style={{ width: 56, height: 56 }} src={photo.dataUrl} alt="Ảnh hội viên" /> : null

  return (
    <>
    <Modal
      title={member ? 'Sửa hội viên' : 'Thêm hội viên'}
      size="large"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" type="submit" form="member-form" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu'}</Button>
        </>
      }
    >
      <form id="member-form" className="cn-form" onSubmit={submit} noValidate>
        {errs.form && <div className="form-error" role="alert">{errs.form}</div>}
        {showErr && missing > 0 && <div className="form-error" role="alert">Còn {missing} ô bắt buộc (*) chưa nhập, đã khoanh đỏ.</div>}
        <section className="cn-box">
          <h3 className="cn-box-title">Thông tin liên hệ</h3>
          <div className="form-grid cols-3">
            <Field label="Họ tên" htmlFor="m-name" required>
              <Input id="m-name" invalid={showErr && !nameOk} value={f.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="Số điện thoại" htmlFor="m-phone" required error={errs.phone}>
              <Input id="m-phone" type="tel" inputMode="tel" invalid={!!errs.phone || (showErr && !phoneOk)} value={f.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="m-email">
              <Input id="m-email" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="Giới tính" htmlFor="m-gender">
              <Segmented<string> fill ariaLabel="Giới tính" value={f.gender} options={[{ value: 'male', label: 'Nam' }, { value: 'female', label: 'Nữ' }]} onChange={(v) => set('gender', (v === f.gender ? '' : v) as Gender | '')} />
            </Field>
            <Field label="Năm sinh" htmlFor="m-dob" error={showErr && !yearOk ? 'Nhập năm sinh 4 chữ số, ví dụ 1998' : undefined}>
              <Input id="m-dob" inputMode="numeric" maxLength={4} placeholder="Ví dụ: 1998" invalid={showErr && !yearOk} value={f.dob} onChange={(e) => set('dob', e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>
        </section>
        <section className="cn-box">
          <h3 className="cn-box-title">Trạng thái và chi nhánh</h3>
          <div className="form-grid cols-3">
            <Field label="Trạng thái" htmlFor="m-status">
              <Select id="m-status" value={f.status} onChange={(e) => set('status', e.target.value as MemberStatus)}>
                <option value="active">Đang hiệu lực</option>
                <option value="expired">Hết hạn</option>
                <option value="frozen">Bảo lưu</option>
              </Select>
            </Field>
            <Field label="Chi nhánh" htmlFor="m-branch" required>
              <Select id="m-branch" aria-invalid={showErr && !branchOk ? true : undefined} value={f.branch_id} onChange={(e) => set('branch_id', e.target.value)}>
                <option value="">Chọn chi nhánh</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
          </div>
        </section>
        <section className="cn-box">
          <h3 className="cn-box-title">Ảnh và khuôn mặt</h3>
          <div className="face-line">
            {thumb}
            <Button onClick={() => setFaceOpen(true)}>Chụp ảnh, đăng ký khuôn mặt</Button>
            <span className="hint-muted">{`${hasPhoto ? 'Đã có ảnh.' : 'Chưa có ảnh.'}${faceId ? ` Face ID: ${faceId}.` : ''}`}</span>
          </div>
        </section>
      </form>
    </Modal>
    {faceOpen && <FaceModal member={member} initialPhoto={photo} initialFaceId={faceId} onSave={saveFace} onClose={() => setFaceOpen(false)} />}
    </>
  )
}
