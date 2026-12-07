import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAll } from '../lib/fetchAll'
import { apiError } from '../lib/errors'
import { paymentCode } from '../lib/contracts'
import { METHODS, METHOD_LABEL, PAY_STATUS, downloadBlob, fmtDate, fmtMoney, toCSV, todayISO } from '../lib/format'
import { useBranch } from '../context/BranchContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/Dialogs'
import { usePermission } from '../context/usePermission'
import { PendingPanel } from '../components/PayModal'
import { PaymentReceiptModal } from '../components/PaymentReceiptModal'
import { EditPaymentModal } from '../components/EditPaymentModal'
import { MemberProfilePopup } from './Members'
import { ContractLink } from '../components/EntityLinks'
import { api } from '../lib/api'
import { Button, Chip, DataTable, Field, Icon, Kpi, KpiRow, Select, useToast, type Column } from '../components/ui'
import type { Contract, PayMethod, Payment } from '../types'
import { makeMatcher } from '../lib/search'

export function paymentsToCSV(rows: Payment[]) {
  return toCSV([
    ['Mã phiếu', 'Ngày', 'Hội viên', 'Hợp đồng', 'Hình thức', 'Nhân viên thu', 'Trạng thái', 'Số tiền'],
    ...rows.map((p) => [paymentCode(p), fmtDate(p.created_at), p.contract?.member?.name ?? '', p.contract?.code ?? '', METHOD_LABEL[p.method], p.created_by_name ?? '', PAY_STATUS[p.status].label, p.amount]),
  ])
}

const shift = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
const dow = (iso: string) => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7
const monthStart = (iso: string, n = 0) => { const d = new Date(iso + 'T00:00:00Z'); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10) }
const RANGES: { v: string; label: string; get: (t: string) => [string, string] }[] = [
  { v: 'today', label: 'Hôm nay', get: (t) => [t, t] },
  { v: 'yesterday', label: 'Hôm qua', get: (t) => [shift(t, -1), shift(t, -1)] },
  { v: 'week', label: 'Tuần này', get: (t) => [shift(t, -dow(t)), t] },
  { v: 'lastweek', label: 'Tuần trước', get: (t) => [shift(t, -dow(t) - 7), shift(t, -dow(t) - 1)] },
  { v: 'month', label: 'Tháng này', get: (t) => [monthStart(t), t] },
  { v: 'lastmonth', label: 'Tháng trước', get: (t) => [monthStart(t, -1), shift(monthStart(t), -1)] },
]

interface PayFilters { from: string; to: string; method: string; status: string; staff: string }

function PayFilterModal({ value, staff, onApply, onClose }: { value: PayFilters; staff: string[]; onApply: (f: PayFilters) => void; onClose: () => void }) {
  const [f, setF] = useState<PayFilters>(value)
  const set = (k: keyof PayFilters) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const cur = RANGES.find((r) => { const [a, b] = r.get(todayISO()); return a === f.from && b === f.to })?.v
  return (
    <Modal
      title="Bộ lọc phiếu thu"
      onClose={onClose}
      footer={<><Button onClick={() => { const [a, b] = RANGES[0].get(todayISO()); onApply({ from: a, to: b, method: '', status: '', staff: '' }) }}>Về mặc định</Button><Button variant="primary" onClick={() => onApply(f)}>Áp dụng</Button></>}
    >
      <div className="seg-quick" role="group" aria-label="Chọn nhanh giai đoạn">
        {RANGES.map((r) => <button key={r.v} type="button" className={`chip-pick${cur === r.v ? ' on' : ''}`} onClick={() => { const [a, b] = r.get(todayISO()); setF((x) => ({ ...x, from: a, to: b })) }}>{r.label}</button>)}
      </div>
      <div className="form-grid">
        <Field label="Từ ngày" htmlFor="pf-from"><input id="pf-from" className="input" type="date" value={f.from} onChange={set('from')} /></Field>
        <Field label="Đến ngày" htmlFor="pf-to"><input id="pf-to" className="input" type="date" value={f.to} onChange={set('to')} /></Field>
        <Field label="Hình thức" htmlFor="pf-method">
          <Select id="pf-method" value={f.method} onChange={set('method')}>
            <option value="">Mọi hình thức</option>
            {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
          </Select>
        </Field>
        <Field label="Trạng thái" htmlFor="pf-status">
          <Select id="pf-status" value={f.status} onChange={set('status')}>
            <option value="">Mọi trạng thái</option>
            {Object.entries(PAY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
        <Field label="Nhân viên thu" htmlFor="pf-staff">
          <Select id="pf-staff" value={f.staff} onChange={set('staff')}>
            <option value="">Tất cả nhân viên</option>
            {staff.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}

export default function Payments() {
  const { branchId } = useBranch()
  const { can } = usePermission()
  const toast = useToast()
  const [selected, setSelected] = useState<string[]>([])
  const [delOpen, setDelOpen] = useState(false)
  const [delBusy, setDelBusy] = useState(false)
  const [delErr, setDelErr] = useState('')
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState<PayFilters>(() => { const t = todayISO(); return { from: t, to: t, method: '', status: '', staff: '' } })
  const [filterOpen, setFilterOpen] = useState(false)
  const { from, to, method, status, staff } = filters
  const [rows, setRows] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<Payment | null>(null)
  const [editing, setEditing] = useState<Payment | null>(null)
  const [receipt, setReceipt] = useState<{ payment: Payment; contract: Contract } | null>(null)
  const [memberId, setMemberId] = useState<string | null>(null)

  const openReceipt = async (p: Payment) => {
    try {
      const { data } = await api.get<{ data: Contract }>(`/contracts/${p.contract_id}`)
      setReceipt({ payment: p, contract: data.data })
    } catch (e) {
      setError(apiError(e).message)
    }
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRows(await fetchAll<Payment>('/payments', { from: from || undefined, to: to || undefined, method: method || undefined, status: status || undefined, branch_id: branchId ?? undefined }))
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [from, to, method, status, branchId])
  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const k = q.trim()
    const match = makeMatcher(k)
    const byStaff = staff ? rows.filter((p) => (p.created_by_name ?? '') === staff) : rows
    if (!k) return byStaff
    return byStaff.filter((p) => match([paymentCode(p), p.contract?.code, p.contract?.member?.name]))
  }, [rows, q, staff])
  const staffNames = useMemo(() => [...new Set([...rows.map((p) => p.created_by_name ?? '').filter(Boolean), ...(staff ? [staff] : [])])].sort((a, b) => a.localeCompare(b, 'vi')), [rows, staff])
  const selectedRows = filtered.filter((p) => selected.includes(p.id))
  const delPayments = async () => {
    setDelBusy(true)
    setDelErr('')
    const failed: string[] = []
    let lastErr = ''
    for (const p of selectedRows) {
      try {
        await api.delete(`/payments/${p.id}`)
      } catch (e) {
        failed.push(p.id)
        lastErr = apiError(e).message
      }
    }
    setDelBusy(false)
    setSelected(failed)
    if (failed.length) {
      setDelErr(`Không xóa được ${failed.length}/${selectedRows.length} phiếu: ${lastErr}`)
    } else {
      setDelOpen(false)
    }
    if (failed.length < selectedRows.length) {
      toast(`Đã xóa ${selectedRows.length - failed.length} phiếu thu`)
      load()
    }
  }
  const t0 = todayISO()
  const activeFilters = [method, status, staff].filter(Boolean).length
  const quick = RANGES.find((r) => { const [a, b] = r.get(t0); return a === from && b === to })?.v ?? ''

  const confirmed = filtered.filter((p) => p.status === 'confirmed')
  const sum = (l: Payment[]) => l.reduce((s, p) => s + p.amount, 0)
  const byMethod = (m: PayMethod) => sum(confirmed.filter((p) => p.method === m))
  const pendingSum = sum(filtered.filter((p) => p.status === 'pending'))

  const columns: Column<Payment>[] = [
    { key: 'code', header: 'Mã phiếu thu', sortValue: (p) => paymentCode(p), render: (p) => <button type="button" className="cell-link cell-main" onClick={() => openReceipt(p)}>{paymentCode(p)}</button> },
    { key: 'at', header: 'Ngày', sortValue: (p) => p.created_at, render: (p) => fmtDate(p.created_at) },
    { key: 'member', header: 'Hội viên', sortValue: (p) => p.contract?.member?.name, render: (p) => (p.contract?.member ? (p.contract.member.id ? <button type="button" className="cell-link cell-main" onClick={() => setMemberId(p.contract!.member!.id!)}>{p.contract.member.name}</button> : <div className="cell-main">{p.contract.member.name}</div>) : <span className="hint-muted">Khách lẻ</span>) },
    { key: 'contract', header: 'Hợp đồng', sortValue: (p) => p.contract?.code, render: (p) => <ContractLink id={p.contract_id} onChanged={load}>{p.contract?.code ?? p.contract_id}</ContractLink> },
    { key: 'method', header: 'Hình thức', sortValue: (p) => METHOD_LABEL[p.method], render: (p) => METHOD_LABEL[p.method] },
    { key: 'staff', header: 'Nhân viên thu', sortValue: (p) => p.created_by_name ?? '', render: (p) => p.created_by_name ?? <span className="hint-muted">-</span> },
    { key: 'amount', header: 'Số tiền', numeric: true, sortValue: (p) => p.amount, render: (p) => <span className="cell-main">{fmtMoney(p.amount)}</span> },
    {
      key: 'status', header: 'Trạng thái', sortValue: (p) => p.status,
      render: (p) => (
        <span className="row-tools">
          <Chip tone={PAY_STATUS[p.status].tone ?? 'neutral'}>{PAY_STATUS[p.status].label}</Chip>
          {p.status === 'pending' && <Button small onClick={() => setPending(p)}>{p.method === 'vietqr' ? 'Xem QR' : 'Xác nhận'}</Button>}
          {can('payments.update') && (p.status === 'pending' || p.status === 'confirmed') && <Button small onClick={() => setEditing(p)}>Sửa</Button>}
        </span>
      ),
    },
  ]

  return (
    <>
      <div className="page-head members-head">
        <h1>Phiếu thu</h1>
        <div className="members-filters">
        {selected.length > 0 && <span className="sel-chip"><button type="button" aria-label="Bỏ chọn tất cả" onClick={() => setSelected([])}>×</button>Đã chọn {selected.length} phiếu</span>}
        <input className="input" type="search" placeholder="Tìm mã phiếu, tên, mã hợp đồng" aria-label="Tìm phiếu thu" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Chọn nhanh giai đoạn" value={quick} onChange={(e) => { const r = RANGES.find((x) => x.v === e.target.value); if (r) { const [a, b] = r.get(todayISO()); setFilters((x) => ({ ...x, from: a, to: b })) } }}>
          {!quick && <option value="">{fmtDate(from)} - {fmtDate(to)}</option>}
          {RANGES.map((r) => <option key={r.v} value={r.v}>{r.label}</option>)}
        </Select>
        <Button onClick={() => setFilterOpen(true)}>Bộ lọc{activeFilters ? ` (${activeFilters})` : ''}</Button>
        </div>
        <div className="page-action">
          {can('payments.delete') && selected.length > 0 && <Button variant="danger" onClick={() => { setDelErr(''); setDelOpen(true) }}>Xóa {selected.length} phiếu</Button>}
          <Button onClick={() => downloadBlob(new Blob(['﻿' + paymentsToCSV(filtered)], { type: 'text/csv;charset=utf-8' }), 'phieu-thu.csv')} disabled={filtered.length === 0}><Icon name="download" size={16} />Xuất CSV</Button>
        </div>
      </div>
      <KpiRow>
        <Kpi value={filtered.length} label="Số phiếu" />
        <Kpi value={fmtMoney(sum(confirmed))} label="Thực thu" />
        <Kpi value={fmtMoney(pendingSum)} label="Chờ xác nhận" />
        <Kpi value={fmtMoney(byMethod('cash'))} label="Tiền mặt" />
        <Kpi value={fmtMoney(byMethod('transfer'))} label="Chuyển khoản" />
        <Kpi value={fmtMoney(byMethod('vietqr'))} label="VietQR" />
        <Kpi value={fmtMoney(byMethod('ewallet'))} label="Ví điện tử" />
      </KpiRow>
      <div className="card payments-table">
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(p) => p.id}
          selectable
          selected={selected}
          onSelectionChange={setSelected}
          loading={loading}
          error={error}
          emptyText="Không có giao dịch"
          itemLabel="phiếu"
        />
        <div className="totals-row"><span>Tổng thực thu ({confirmed.length} phiếu)</span><b className="num">{fmtMoney(sum(confirmed))}</b></div>
      </div>
      {filterOpen && <PayFilterModal value={filters} staff={staffNames} onClose={() => setFilterOpen(false)} onApply={(f) => { setFilters(f); setFilterOpen(false) }} />}
      {pending && (
        <Modal title="Giao dịch chờ xác nhận" size="large" onClose={() => { setPending(null); load() }} footer={<Button onClick={() => { setPending(null); load() }}>Đóng</Button>}>
          <PendingPanel payment={pending} onConfirmed={load} />
        </Modal>
      )}
      {delOpen && (
        <ConfirmDialog
          title="Xóa phiếu thu"
          danger
          confirmLabel={`Xóa ${selectedRows.length} phiếu`}
          busy={delBusy}
          onClose={() => setDelOpen(false)}
          message={<><p style={{ margin: 0 }}>Xóa hẳn {selectedRows.length} phiếu thu ({fmtMoney(sum(selectedRows))}). Công nợ hợp đồng được tính lại. Không thể hoàn tác.</p>{delErr && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{delErr}</div>}</>}
          onConfirm={delPayments}
        />
      )}
      {editing && <EditPaymentModal payment={editing} onClose={() => setEditing(null)} onSaved={load} />}
      {receipt && <PaymentReceiptModal payment={receipt.payment} contract={receipt.contract} onClose={() => setReceipt(null)} />}
      {memberId && <MemberProfilePopup id={memberId} onClose={() => setMemberId(null)} />}
    </>
  )
}
