import { Icon } from '../components/icons'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { EVENT_LABEL, METHOD_LABEL, PAY_STATUS, contractActions, daysLeft, daysLeftText, isPtCategory, todayISO, fmtDate, fmtDateTime, fmtMoney, memberStatus } from '../lib/format'
import { hasHsd, ptUsageMonths } from '../lib/pt'
import { contractValues, renderDocHtml, templateKeyOf, trainingAppendixHtml } from '../lib/printDoc'
import { usePermission } from '../context/usePermission'
import { ConfirmDialog, FormDialog } from '../components/Dialogs'
import { Modal } from '../components/Modal'
import { ContractDriveStatus } from './ContractDrive'
import { PayModal, PendingPanel } from '../components/PayModal'
import { InvoiceModal } from '../components/InvoiceModal'
import { SignaturePad } from '../components/SignaturePad'
import { useToast } from '../components/Toast'
import { BranchTag, Button, Chip, DataTable, Field, Input, Kpi, KpiRow, PageHeader, Panel, type Column } from '../components/ui'
import { MemberAvatar } from '../components/MemberAvatar'
import { MemberLink } from '../components/EntityLinks'
import { StaffModal } from '../components/StaffModal'
import { EditContractModal } from '../components/EditContractModal'
import { PaymentReceiptModal } from '../components/PaymentReceiptModal'
import type { Contract, Member, Payment } from '../types'

export function BundleSection({ c, onOpen }: { c: Pick<Contract, 'bundled_contracts' | 'bundle_of_id'>; onOpen?: (id: string) => void }) {
  return (
    <>
      {c.bundle_of_id && (
        <div className="info-ok" role="status" style={{ marginBottom: 16 }}>
          Hợp đồng này đi kèm gói PT. {onOpen ? <button type="button" className="cell-link" onClick={() => onOpen(c.bundle_of_id!)}>Xem hợp đồng gói PT</button> : <Link to={`/contracts/${c.bundle_of_id}`}>Xem hợp đồng gói PT</Link>}
        </div>
      )}
    </>
  )
}

interface TrainingRow { id: string; kind: 'pt_1on1' | 'pt_1on2' | 'group'; start_at: string; end_at: string; completed_at: string | null; trainer: string | null; title: string; note: string | null; signed_at: string | null; signature?: string | null }
interface TrainingHistory { rows: TrainingRow[]; summary: { sessions_total: number | null; sessions_left: number | null; done: number } }

type Dlg =null | 'delete' | { delPay: { payments: number; total: number } } | 'sign' | 'pay' | 'activate' | 'freeze' | 'cancel' | 'staff' | 'edit' | 'invoice' | { pending: Payment } | { receipt: Payment }

export default function ContractDetail() {
  const { id } = useParams()
  return <ContractView key={id} id={id ?? ''} />
}

function TrainingNote({ row, canEdit, onSaved }: { row: TrainingRow; canEdit: boolean; onSaved: (note: string | null) => void }) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState('')
  const [busy, setBusy] = useState(false)
  const start = () => { setVal(row.note ?? ''); setEditing(true) }
  const save = async () => {
    setBusy(true)
    try {
      const note = val.trim() || null
      await api.patch(`/pt/sessions/${row.id}/note`, { note })
      onSaved(note)
      setEditing(false)
    } catch (e) {
      toast(apiError(e).message, true)
    } finally {
      setBusy(false)
    }
  }
  if (editing) {
    return (
      <span className="note-edit">
        <Input autoFocus maxLength={500} value={val} aria-label="Ghi chú buổi tập" onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false) }} />
        <Button small variant="primary" disabled={busy} onClick={save}>{busy ? 'Đang lưu...' : 'Lưu'}</Button>
        <Button small disabled={busy} onClick={() => setEditing(false)}>Hủy</Button>
      </span>
    )
  }
  return (
    <span className="note-view">
      <span>{row.note || '-'}</span>
      {canEdit && <Button small className="btn-icon btn-icon-sm" title="Sửa ghi chú" aria-label="Sửa ghi chú" onClick={start}><Icon name="edit" size={16} /></Button>}
    </span>
  )
}

function IconAction({ icon, label, variant, onClick }: { icon: string; label: string; variant?: 'primary' | 'danger' | 'secondary'; onClick: () => void }) {
  return <Button variant={variant} className="btn-icon" title={label} aria-label={label} onClick={onClick}><Icon name={icon} size={20} /></Button>
}

export function ContractPopup({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => void }) {
  const [cur, setCur] = useState(id)
  return <ContractView key={cur} id={cur} popup={{ onClose: () => { onChanged?.(); onClose() }, onOpen: setCur }} />
}

interface PopupCtl { onClose: () => void; onOpen: (id: string) => void }

function ContractView({ id, popup }: { id: string; popup?: PopupCtl }) {
  const { can } = usePermission()
  const toast = useToast()
  const navigate = useNavigate()
  const [c, setC] = useState<Contract | null>(null)
  const [error, setError] = useState('')
  const [dlg, setDlg] = useState<Dlg>(null)
  const [busy, setBusy] = useState(false)
  const [dErr, setDErr] = useState('')
  const [sig, setSig] = useState<string | null>(null)
  const [until, setUntil] = useState('')
  const [mem, setMem] = useState<Member | null>(null)
  const [training, setTraining] = useState<TrainingHistory | null>(null)
  const hasTraining = !!c && ['pt_1on1', 'pt_1on2', 'pt_group'].includes(c.package.category)
  useEffect(() => {
    if (!id || !hasTraining) return
    api.get<{ data: TrainingHistory }>(`/contracts/${id}/training-history`).then((r) => setTraining(r.data.data)).catch(() => setTraining(null))
  }, [id, hasTraining, c?.sessions_left])
  const trainNo = new Map((training?.rows ?? []).map((r, i, a) => [r.id, a.length - i]))
  const trainTotal = training?.summary.sessions_total
  const trainCols: Column<TrainingRow>[] = [
    { key: 'no', header: 'Buổi', render: (r) => `${trainNo.get(r.id) ?? '-'}/${trainTotal ?? '-'}` },
    { key: 'at', header: 'Ngày giờ', sortValue: (r) => r.start_at, render: (r) => fmtDateTime(r.start_at) },
    { key: 'kind', header: 'Loại', render: (r) => (r.kind === 'group' ? 'Nhóm' : r.kind === 'pt_1on2' ? '1-2' : '1-1') },
    { key: 'trainer', header: 'HLV', sortValue: (r) => r.trainer ?? '', render: (r) => r.trainer ?? '-' },
    { key: 'done', header: 'Hoàn thành', sortValue: (r) => r.completed_at ?? '', render: (r) => (r.completed_at ? fmtDateTime(r.completed_at) : '-') },
    { key: 'signed', header: 'KH xác nhận', render: (r) => (r.kind === 'group' ? '-' : r.signed_at ? <Chip tone="ok">Đã ký</Chip> : <Chip tone="warn">Chưa ký</Chip>) },
    { key: 'note', header: 'Note', render: (r) => <TrainingNote row={r} canEdit={can('pt_sessions.create') && r.kind !== 'group'} onSaved={(note) => setTraining((t) => t && { ...t, rows: t.rows.map((x) => (x.id === r.id ? { ...x, note } : x)) })} /> },
  ]
  const memberId = c?.member_id
  useEffect(() => {
    if (!memberId || !can('members.read')) return
    api.get(`/members/${memberId}`).then((r) => setMem(r.data.data)).catch(() => {})
  }, [memberId, can])

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/contracts/${id}`)
      setC(data.data)
    } catch (e) {
      setError(apiError(e).message)
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  const close = () => {
    setDlg(null)
    setDErr('')
    setSig(null)
  }
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    setDErr('')
    try {
      await fn()
      toast(ok)
      close()
      await load()
    } catch (e) {
      const a = apiError(e)
      setDErr(a.code === 'INVALID_STATE' ? 'Trạng thái hợp đồng đã thay đổi, hãy tải lại trang. ' + a.message : a.message)
    } finally {
      setBusy(false)
    }
  }

  if (error) return popup ? <Modal title="Hợp đồng" onClose={popup.onClose} footer={<Button onClick={popup.onClose}>Đóng</Button>}><div className="form-error" role="alert">{error}</div></Modal> : <div className="empty" role="alert">{error} <Link to="/contracts">Về danh sách</Link></div>
  if (!c) return popup ? null : <div className="loading">Đang tải...</div>

  const a = contractActions(c, can)
  const post = (path: string, body?: object) => api.post(`/contracts/${c.id}/${path}`, body ?? {})
  const del = async (confirmPayments: boolean) => {
    setBusy(true)
    try {
      await api.delete(`/contracts/${c.id}`, { params: confirmPayments ? { confirm_payments: 1 } : {} })
      toast('Đã xóa hợp đồng')
      if (popup) popup.onClose()
      else navigate('/contracts')
    } catch (e) {
      const body = (e as { response?: { data?: { error?: { code?: string; payments?: number; total?: number } } } }).response?.data?.error
      if (body?.code === 'HAS_PAYMENTS') setDlg({ delPay: { payments: body.payments ?? 0, total: body.total ?? 0 } })
      else { setDlg(null); toast(apiError(e).message) }
    } finally {
      setBusy(false)
    }
  }
  const variant = (k: 'sign' | 'activate' | 'pay') => (a.primary === k ? 'primary' : 'secondary')

  const printFreeze = async () => {
    const w = window.open('', '_blank')
    if (!w) { toast('Trình duyệt đang chặn cửa sổ mới, hãy cho phép rồi thử lại', true); return }
    try {
      const { data } = await api.get<{ data: { key: string; title: string; body: string }[] }>('/settings/print-templates')
      const tpl = data.data.find((t) => t.key === 'freeze_form')
      if (!tpl) throw new Error('Chưa có mẫu in')
      const ev = (c.events ?? []).slice().reverse().find((e) => e.type === 'frozen')
      const from = ev ? ev.created_at.slice(0, 10) : todayISO()
      const to = c.frozen_until ?? from
      const span = Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
      const values = { ...contractValues(c), bao_luu_tu: fmtDate(from), bao_luu_den: fmtDate(to), so_ngay_bao_luu: String(span), so_ngay_con: String(c.frozen_remaining_days ?? '-'), phi_bao_luu: fmtMoney(isPtCategory(c.package.category) ? 500000 : 300000), ly_do: ev?.reason ?? '-' }
      w.document.write(renderDocHtml(tpl.title, tpl.body, values, true))
      w.document.close()
    } catch (e) {
      w.close()
      toast(apiError(e).message, true)
    }
  }

  const pdf = async () => {
    const w = window.open('', '_blank')
    if (!w) { toast('Trình duyệt đang chặn cửa sổ mới, hãy cho phép rồi thử lại', true); return }
    try {
      const { data } = await api.get<{ data: { key: string; title: string; body: string }[] }>('/settings/print-templates')
      const tpl = data.data.find((t) => t.key === templateKeyOf(c.package.category))
      if (!tpl) throw new Error('Chưa có mẫu in')
      const values = contractValues(c)
      let appendix: string | undefined
      if (c.package.category === 'pt_1on1' || c.package.category === 'pt_1on2') {
        const th = await api.get<{ data: TrainingHistory }>(`/contracts/${c.id}/training-history`, { params: { signatures: 1 } })
        appendix = trainingAppendixHtml(values, th.data.data.rows, th.data.data.summary.sessions_total)
      }
      w.document.write(renderDocHtml(tpl.title, tpl.body, values, true, undefined, appendix))
      w.document.close()
    } catch (e) {
      w.close()
      toast(apiError(e).message, true)
    }
  }

  const pays = c.payments ?? []
  const pendingSum = pays.filter((p) => p.status === 'pending').reduce((s, p) => s + p.amount, 0)

  const st = memberStatus({ status: c.status, end_date: c.end_date, start_date: c.start_date })
  const payCols: Column<Payment>[] = [
    { key: 'at', header: 'Thời gian', sortValue: (p) => p.created_at, render: (p) => fmtDateTime(p.created_at) },
    { key: 'method', header: 'Hình thức', render: (p) => <>{METHOD_LABEL[p.method]}{p.ref ? <div className="cell-sub">{p.ref}</div> : null}</> },
    { key: 'status', header: 'Trạng thái', render: (p) => <><Chip tone={PAY_STATUS[p.status].tone ?? 'neutral'}>{PAY_STATUS[p.status].label}</Chip>{p.refund_requested && p.status === 'confirmed' ? <div className="cell-sub">Đã đề nghị hoàn</div> : null}</> },
    { key: 'amount', header: 'Số tiền', numeric: true, sortValue: (p) => p.amount, render: (p) => fmtMoney(p.amount) },
    {
      key: 'act', header: '', className: 'actions',
      render: (p) => (
        <>
          {p.status === 'pending' && <Button small onClick={() => setDlg({ pending: p })}>{p.method === 'vietqr' ? 'Xem QR / xác nhận' : 'Xác nhận'}</Button>}
          <Button small className="btn-icon btn-icon-sm" title="Xem phiếu thu" aria-label="Xem phiếu thu" onClick={() => setDlg({ receipt: p })}><Icon name="eye" size={18} /></Button>
        </>
      ),
    },
  ]

  const openContract = (cid: string) => (popup ? popup.onOpen(cid) : navigate(`/contracts/${cid}`))
  const main = (
    <>
      {!popup && (
        <PageHeader
          title={c.code}
          sub={<><Chip tone={st.tone}>{st.label}</Chip> <BranchTag branch={c.branch} /></>}
          action={<Link className="btn" to="/contracts">Danh sách hợp đồng</Link>}
        />
      )}

      <BundleSection c={c} onOpen={popup ? popup.onOpen : undefined} />
      <KpiRow>
        <Kpi value={c.bundle_of_id && c.total_amount === 0 ? 'Kèm gói PT' : fmtMoney(c.total_amount)} label="Giá trị" />
        <Kpi value={fmtMoney(c.paid_amount)} label="Đã thu" />
        <Kpi value={<span className={c.debt_amount > 0 ? 'text-bad' : ''}>{fmtMoney(c.debt_amount)}</span>} label="Còn nợ" />
        {c.debt_amount > 0 && c.due_date && <Kpi value={<span className={(c.overdue_days ?? 0) > 0 ? 'text-bad' : ''}>{fmtDate(c.due_date)}{(c.overdue_days ?? 0) > 0 && <> <Chip tone="bad">quá hạn {c.overdue_days} ngày</Chip></>}</span>} label="Hạn đóng" />}
        {hasHsd(c.package.category) && <Kpi value={c.usage_deadline ? fmtDate(c.usage_deadline) : '-'} label="Hạn sử dụng gói PT" />}
        <Kpi value={c.status === 'frozen' && c.frozen_remaining_days != null ? `${c.frozen_remaining_days} ngày (đang bảo lưu)` : c.sessions_total != null ? <>{c.sessions_left ?? 0}/{c.sessions_total} <span className="cell-sub">còn lại</span></> : daysLeftText(c.end_date) || '-'} label={c.sessions_total != null ? 'Số buổi' : 'Thời hạn còn lại'} />
      </KpiRow>

      <div className="detail-grid">
        <Panel title="Thông tin hợp đồng">
          <div className="contract-info-row">
          <div className="profile-photo"><MemberAvatar member={{ id: c.member.id, name: c.member.name, has_photo: mem?.has_photo, photo_version: mem?.photo_version }} size={280} /></div>
          <div className="contract-info-main">
          <dl className="kv">
            <ContractDriveStatus contractId={c.id} signed={c.status !== 'draft'} />
            <dt>Hội viên</dt><dd><span className="cell-person"><span><MemberLink id={c.member_id} className="cell-link">{c.member.name}</MemberLink>, {c.member.phone}</span></span></dd>
            <dt>Dịch vụ</dt><dd>{c.package.name}</dd>
            {(c.bundled_contracts ?? []).map((b) => {
              const s = memberStatus({ status: b.status, end_date: b.end_date, start_date: b.start_date })
              return (
                <div key={b.id} style={{ display: 'contents' }}>
                  <dt>Gói member đi kèm</dt>
                  <dd>{b.package.name} <button type="button" className="cell-link" onClick={() => openContract(b.id)}>{b.code}</button> <Chip tone={s.tone}>{s.label}</Chip> <span className="cell-sub">{fmtDate(b.start_date)} - {fmtDate(b.end_date)}</span></dd>
                </div>
              )
            })}
            <dt>Bắt đầu</dt><dd>{fmtDate(c.start_date)}</dd>
            <dt>Kết thúc</dt><dd>{fmtDate(c.end_date)}</dd>
            {hasHsd(c.package.category) && (<><dt>Hạn sử dụng gói PT</dt><dd>{c.usage_deadline ? fmtDate(c.usage_deadline) : '-'} <span className="cell-sub">(HSD = Ngày hết hạn + {ptUsageMonths(c.sessions_total)} tháng)</span></dd></>)}
            {c.frozen_until && (<><dt>Bảo lưu đến</dt><dd>{fmtDate(c.frozen_until)}</dd></>)}
            <dt>Giảm giá</dt><dd>{fmtMoney(c.discount)}</dd>
            <dt>Nhân viên Sale</dt><dd>{c.sale?.name ?? <span className="hint-muted">Chưa gán</span>}</dd>
            <dt>PT phụ trách</dt><dd>{c.pt?.name ?? <span className="hint-muted">Chưa gán</span>}{can('contracts.create') && c.status !== 'cancelled' && <> <Button small onClick={() => setDlg('staff')}>Đổi PT</Button></>}</dd>
            {c.note && (<><dt>Ghi chú</dt><dd>{c.note}</dd></>)}
          </dl>
          {pendingSum > 0 && <div className="pending-box" role="status" style={{ marginTop: 12 }}><Chip tone="warn">Chờ xác nhận</Chip> {fmtMoney(pendingSum)} chưa tính vào đã thu.</div>}
          <div className="actions-area" role="group" aria-label="Thao tác hợp đồng">
            {a.sign && <IconAction icon="sign" label="Ký hợp đồng" variant={variant('sign')} onClick={() => setDlg('sign')} />}
            {a.activate && <IconAction icon="play" label="Kích hoạt" variant={variant('activate')} onClick={() => setDlg('activate')} />}
            {a.activateBlockedByDebt && <IconAction icon="play" label="Kích hoạt (chưa đủ tiền)" onClick={() => setDlg('activate')} />}
            {a.pay && (c.debt_amount > 0
              ? <Button variant={variant('pay')} onClick={() => setDlg('pay')}>Thu tiền</Button>
              : <IconAction icon="payments" label="Thu tiền" variant={variant('pay')} onClick={() => setDlg('pay')} />)}
            {a.freeze && <IconAction icon="pause" label="Bảo lưu" onClick={() => setDlg('freeze')} />}
            {a.unfreeze && <IconAction icon="play" label="Kích hoạt lại" onClick={() => run(() => post('unfreeze'), 'Đã kích hoạt lại, hợp đồng chạy tiếp các ngày còn lại')} />}
            {can('contracts.edit') && c.status !== 'cancelled' && <IconAction icon="edit" label="Sửa hợp đồng" onClick={() => setDlg('edit')} />}
            {a.pdf && <IconAction icon="eye" label="Xem hợp đồng" onClick={pdf} />}
            {c.status === 'frozen' && <IconAction icon="eye" label="In phiếu bảo lưu" onClick={printFreeze} />}
            {can('payments.create') && c.status !== 'cancelled' && c.paid_amount > 0 && <IconAction icon="invoice" label="Lập hóa đơn VAT" onClick={() => setDlg('invoice')} />}
            {a.cancel && <IconAction icon="ban" label="Hủy hợp đồng" variant="danger" onClick={() => setDlg('cancel')} />}
            {can('contracts.edit') && <IconAction icon="trash" label="Xóa hợp đồng" variant="danger" onClick={() => setDlg('delete')} />}
          </div>
          </div>
          </div>
        </Panel>

        <Panel title="Lịch sử hợp đồng" count={`${(c.events ?? []).length} sự kiện`}>
          <ol className="timeline">
            {(c.events ?? []).slice().reverse().map((e) => (
              <li key={e.id}>
                <b>{EVENT_LABEL[e.type] ?? e.type}</b>
                <div className="cell-sub">{fmtDateTime(e.created_at)}{e.by_user_name ? `, ${e.by_user_name}` : ''}</div>
                {e.type === 'frozen' && (e.diff as { until?: string } | null)?.until && <div>Bảo lưu đến {fmtDate((e.diff as { until: string }).until)}</div>}
                {e.reason && <div>{e.type.startsWith('payment') ? `Hình thức: ${(METHOD_LABEL as Record<string, string>)[e.reason] ?? e.reason}` : `Lý do: ${e.reason}`}</div>}
              </li>
            ))}
            {(c.events ?? []).length === 0 && <li className="hint-muted">Chưa có sự kiện</li>}
          </ol>
        </Panel>
      </div>

      {hasTraining && (
        <div style={{ marginTop: 16 }}>
          <Panel
            title="Lịch sử tập luyện"
            count={`${training?.summary.done ?? 0} buổi đã tập`}
            note={training && training.summary.sessions_total != null ? `Còn lại ${training.summary.sessions_left ?? 0} / ${training.summary.sessions_total} buổi` : undefined}
            flush
          >
            <div className="train-table"><DataTable columns={trainCols} rows={training?.rows ?? []} rowKey={(r) => r.id} pageSize={10} pageSizes={[10, 25, 50]} emptyText="Chưa có buổi tập nào được PT hoàn thành" itemLabel="buổi" /></div>
          </Panel>
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <Panel title="Thanh toán" count={`${pays.length} khoản`} flush>
          <div className="train-table"><DataTable columns={payCols} rows={pays} rowKey={(p) => p.id} pageSize={3} pageSizes={[3, 10, 25]} emptyText="Chưa có khoản thanh toán" itemLabel="khoản" /></div>
        </Panel>
      </div>
    </>
  )

  const dialogs = (
    <>
      {dlg === 'invoice' && <InvoiceModal contract={c} onClose={close} />}
      {dlg === 'sign' && (
        <Modal
          title="Ký hợp đồng"
          onClose={close}
          footer={
            <>
              <Button onClick={close}>Hủy</Button>
              <Button variant="primary" disabled={!sig || busy} onClick={() => run(() => post('sign', { signature: sig }), 'Đã ký hợp đồng')}>{busy ? 'Đang lưu...' : 'Xác nhận chữ ký'}</Button>
            </>
          }
        >
          <div className="stack">
            {dErr && <div className="form-error" role="alert">{dErr}</div>}
            <SignaturePad onChange={setSig} />
          </div>
        </Modal>
      )}

      {dlg === 'pay' && <PayModal contract={c} onClose={() => { close(); load() }} onChanged={load} />}

      {dlg === 'activate' && (
        <Modal
          title="Kích hoạt hợp đồng"
          onClose={close}
          footer={
            <>
              <Button onClick={close}>Đóng</Button>
              {a.activate && <Button variant="primary" disabled={busy} onClick={() => run(() => post('activate', {}), 'Đã kích hoạt')}>Kích hoạt</Button>}
              {a.activateBlockedByDebt && a.activateWithDebt && (
                <Button variant="danger" disabled={busy} onClick={() => run(() => post('activate', { allow_debt: true }), 'Đã kích hoạt có công nợ')}>Kích hoạt có công nợ</Button>
              )}
            </>
          }
        >
          <div className="stack">
            {dErr && <div className="form-error" role="alert">{dErr}</div>}
            {a.activateBlockedByDebt ? (
              <>
                <div className="form-error">Chưa thể kích hoạt: hợp đồng còn nợ {fmtMoney(c.debt_amount)}. Hãy thu đủ tiền trước.</div>
                {a.activateWithDebt ? <p>Bạn có quyền duyệt, có thể kích hoạt kèm công nợ. Việc này được ghi vào lịch sử.</p> : <p className="hint-muted">Cần người có quyền duyệt hợp đồng để kích hoạt khi còn nợ.</p>}
              </>
            ) : (
              <p>Hợp đồng đã thanh toán đủ. Kích hoạt để hội viên bắt đầu sử dụng.</p>
            )}
          </div>
        </Modal>
      )}

      {dlg === 'edit' && <EditContractModal contract={c} onClose={close} onDone={() => { close(); load() }} />}
      {dlg === 'staff' && <StaffModal contract={c} onClose={close} onDone={() => { close(); load() }} />}

      {dlg === 'freeze' && (
        <FormDialog
          title="Bảo lưu hợp đồng"
          confirmLabel="Bảo lưu"
          error={dErr}
          busy={busy}
          onClose={close}
          extra={
            <Field label="Bảo lưu đến ngày (ngày khách tập lại)" htmlFor="fz-until" hint={`Hợp đồng còn ${Math.max(0, daysLeft(c.end_date) ?? 0)} ngày, giữ nguyên trong thời gian bảo lưu. Đến ngày tập lại, bấm Kích hoạt lại để chạy tiếp.`}>
              <Input id="fz-until" type="date" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} required value={until} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          }
          onSubmit={(reason) => run(() => post('freeze', { until, reason }), 'Đã bảo lưu')}
        />
      )}

      {dlg === 'delete' && (
        <ConfirmDialog
          title="Xóa hợp đồng"
          danger
          confirmLabel="Xóa hợp đồng"
          busy={busy}
          onClose={close}
          message={<p style={{ margin: 0 }}>Xóa hẳn hợp đồng <b>{c.code}</b> của <b>{c.member.name}</b> khỏi hệ thống. Không thể hoàn tác.</p>}
          onConfirm={() => del(false)}
        />
      )}

      {dlg && typeof dlg === 'object' && 'delPay' in dlg && (
        <ConfirmDialog
          title="Hợp đồng đã có phiếu thu"
          danger
          confirmLabel="Xóa luôn phiếu thu"
          busy={busy}
          onClose={close}
          message={<p style={{ margin: 0 }}>Hợp đồng <b>{c.code}</b> có <b>{dlg.delPay.payments}</b> phiếu thu{dlg.delPay.total > 0 ? <> (đã thu <b>{fmtMoney(dlg.delPay.total)}</b>)</> : null}. Bạn có muốn xóa luôn các phiếu thu này không? Phiếu thu bị xóa sẽ không còn tính vào doanh thu. Không thể hoàn tác.</p>}
          onConfirm={() => del(true)}
        />
      )}

      {dlg === 'cancel' && (
        <FormDialog
          title="Hủy hợp đồng"
          danger
          confirmLabel="Xác nhận hủy hợp đồng"
          error={dErr}
          busy={busy}
          onClose={close}
          intro={<p style={{ margin: 0 }}>Bạn sắp hủy hợp đồng <b>{c.code}</b>. Không thể hoàn tác.</p>}
          onSubmit={(reason) => run(() => post('cancel', { reason }), 'Đã hủy hợp đồng')}
        />
      )}

      {dlg && typeof dlg === 'object' && 'pending' in dlg && (
        <Modal title="Giao dịch chờ xác nhận" size="large" onClose={() => { close(); load() }} footer={<Button onClick={() => { close(); load() }}>Đóng</Button>}>
          <PendingPanel payment={dlg.pending} onConfirmed={load} branchId={c.branch_id} who={{ name: c.member.name, code: c.member.code, pkg: c.package.name }} />
        </Modal>
      )}

      {dlg && typeof dlg === 'object' && 'receipt' in dlg && <PaymentReceiptModal payment={dlg.receipt} contract={c} onClose={close} />}
    </>
  )

  if (!popup) return <>{main}{dialogs}</>
  return (
    <>
      <Modal title={`Hợp đồng ${c.code}`} size="xl" className="modal-wide" titleExtra={<><Chip tone={st.tone}>{st.label}</Chip> <BranchTag branch={c.branch} /></>} onClose={popup.onClose} footer={<Button onClick={popup.onClose}>Đóng</Button>}>{main}</Modal>
      {dialogs}
    </>
  )
}
