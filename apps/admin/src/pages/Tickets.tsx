import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDate, fmtDateTime, fmtMoney } from '../lib/format'
import { CUSTOMER_TICKET_TYPES, TICKET_LABEL, TICKET_STATUS, feeText, type TicketStatus } from '../lib/tickets'
import { usePermission } from '../context/usePermission'
import { TicketModal } from '../components/TicketModal'
import { TransferModal } from '../components/TransferModal'
import { TicketDocModal, type TicketDoc } from '../components/TicketDocModal'
import { TicketSignModal } from '../components/TicketSignModal'
import { downloadTicketPdf, loadTicketDoc, printHtml } from '../lib/ticketDoc'
import { FormDialog } from '../components/Dialogs'
import { useToast } from '../components/Toast'
import { Button, Chip, DataTable, PageHeader, Panel, Segmented, type Column } from '../components/ui'
import type { ListResp, Ticket } from '../types'
import { ContractLink, MemberLink } from '../components/EntityLinks'

type StatusFilter = TicketStatus | 'all'
type Tab = 'freeze' | 'transfer' | 'upgrade' | 'other'
const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'all', label: 'Tất cả' },
  { value: 'applied', label: 'Đã áp dụng' },
  { value: 'rejected', label: 'Đã từ chối' },
]
const TAB_LABEL: Record<Tab, string> = { freeze: 'Bảo lưu', transfer: 'Chuyển nhượng', upgrade: 'Nâng cấp', other: 'Hạ cấp, hủy hợp đồng' }

type Payload = { until?: string; to_member?: { name?: string; phone?: string } }
const payloadOf = (t: Ticket) => (t.payload ?? {}) as Payload

export default function Tickets() {
  const toast = useToast()
  const { can } = usePermission()
  const canApprove = can('contracts.approve')
  const canCreate = can('contracts.create')
  const [tab, setTab] = useState<Tab>('freeze')
  const [status, setStatus] = useState<StatusFilter>('pending')
  const [creating, setCreating] = useState(false)
  const [signFor, setSignFor] = useState<Ticket | null>(null)
  const [viewDoc, setViewDoc] = useState<{ doc: TicketDoc; mode: 'view' | 'mail' } | null>(null)
  const [rows, setRows] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rejecting, setRejecting] = useState<Ticket | null>(null)
  const [busyId, setBusyId] = useState('')
  const [rejErr, setRejErr] = useState('')
  const [rejBusy, setRejBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const other = tab === 'other'
      const { data } = await api.get<ListResp<Ticket>>('/tickets', { params: { status: other && status !== 'all' ? status : undefined, type: other ? undefined : tab, limit: 100 } })
      setRows(other ? data.data.filter((t) => !CUSTOMER_TICKET_TYPES.includes(t.type)) : data.data)
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [status, tab])
  useEffect(() => { load() }, [load])

  const approve = async (t: Ticket) => {
    setBusyId(t.id)
    try {
      await api.post(`/tickets/${t.id}/approve`)
      toast('Đã duyệt phiếu')
      await load()
    } catch (e) {
      toast(apiError(e).message, true)
    } finally {
      setBusyId('')
    }
  }

  const docAction = async (t: Ticket, what: 'view' | 'print' | 'mail') => {
    setBusyId(t.id)
    try {
      const d = await loadTicketDoc(t)
      if (what === 'print') printHtml(d.html)
      else setViewDoc({ doc: { ticket: t, ...d }, mode: what })
    } catch (e) {
      toast(apiError(e).message || 'Không thực hiện được', true)
    } finally {
      setBusyId('')
    }
  }
  const docCol: Column<Ticket> = {
    key: 'doc',
    header: '',
    className: 'actions',
    render: (t) => t.status === 'applied' ? (
      <>
        <Button small disabled={busyId === t.id} onClick={() => docAction(t, 'view')}>Xem phiếu</Button>
        <Button small disabled={busyId === t.id} onClick={() => docAction(t, 'print')}>In phiếu</Button>
        <Button small disabled={busyId === t.id} onClick={() => docAction(t, 'mail')}>Gửi mail</Button>
        {t.signed_at
          ? <Button small disabled={busyId === t.id} onClick={() => { setBusyId(t.id); downloadTicketPdf(t).catch((e) => toast(apiError(e).message || 'Không tải được PDF', true)).finally(() => setBusyId('')) }}>Tải PDF</Button>
          : <Button small variant="primary" onClick={() => setSignFor(t)}>Ký xác nhận</Button>}
      </>
    ) : null,
  }
  const signCol: Column<Ticket> = {
    key: 'sign',
    header: 'Chữ ký',
    render: (t) => t.status !== 'applied' ? <span className="hint-muted">-</span> : t.signed_at
      ? <><Chip tone="ok">Đã ký</Chip><div className="cell-sub">{t.emailed_to ? `Đã gửi mail ${t.emailed_to}` : 'Chưa gửi mail'}</div></>
      : t.type === 'transfer'
        ? <><Chip tone={t.signed_parties?.some((x) => x.party === 'transferor') ? 'ok' : 'warn'}>Chuyển nhượng {t.signed_parties?.some((x) => x.party === 'transferor') ? 'đã ký' : 'chưa ký'}</Chip><div style={{ marginTop: 4 }}><Chip tone={t.signed_parties?.some((x) => x.party === 'receiver') ? 'ok' : 'warn'}>Nhận {t.signed_parties?.some((x) => x.party === 'receiver') ? 'đã ký' : 'chưa ký'}</Chip></div></>
        : <Chip tone="warn">Chưa ký</Chip>,
  }
  const contractCol: Column<Ticket> = { key: 'code', header: 'Hợp đồng', sortValue: (t) => t.contract_code, render: (t) => <ContractLink id={t.contract_id} onChanged={load}>{t.contract_code}</ContractLink> }
  const memberCol = (header: string): Column<Ticket> => ({ key: 'member', header, sortValue: (t) => t.member_name, render: (t) => <><MemberLink contractId={t.contract_id}>{t.member_name}</MemberLink><div className="cell-sub">{t.member_code}</div></> })
  const feeCol = (header: string): Column<Ticket> => ({ key: 'fee', header, numeric: true, sortValue: (t) => t.fee, render: (t) => <span className={t.fee < 0 ? 'text-bad' : ''} title={feeText(t.fee)}>{t.fee === 0 ? '-' : fmtMoney(t.fee)}</span> })
  const byCol: Column<Ticket> = { key: 'by', header: 'Người lập', render: (t) => t.requested_by_name ?? '-' }
  const atCol: Column<Ticket> = { key: 'at', header: 'Thời gian', sortValue: (t) => t.created_at, render: (t) => fmtDateTime(t.created_at) }
  const reasonCol = (header: string): Column<Ticket> => ({ key: 'reason', header, render: (t) => t.reason || <span className="hint-muted">-</span> })
  const statusCol: Column<Ticket> = { key: 'status', header: 'Trạng thái', render: (t) => <Chip tone={TICKET_STATUS[t.status].tone}>{TICKET_STATUS[t.status].label}</Chip> }
  const COLS: Record<Tab, Column<Ticket>[]> = {
    freeze: [
      contractCol, memberCol('Hội viên'),
      { key: 'until', header: 'Bảo lưu đến ngày', sortValue: (t) => payloadOf(t).until ?? '', render: (t) => fmtDate(payloadOf(t).until) },
      reasonCol('Lý do'), byCol, atCol, statusCol, signCol, docCol,
    ],
    transfer: [
      contractCol, memberCol('Người chuyển'),
      { key: 'to', header: 'Người nhận', render: (t) => { const m = payloadOf(t).to_member; return m ? <>{m.name ?? '-'}<div className="cell-sub">{m.phone ?? ''}</div></> : <span className="hint-muted">-</span> } },
      feeCol('Phí chuyển nhượng'), byCol, atCol, statusCol, signCol, docCol,
    ],
    upgrade: [contractCol, memberCol('Hội viên'), feeCol('Khách đóng thêm'), reasonCol('Ghi chú'), byCol, atCol, statusCol, signCol, docCol],
    other: [
      contractCol, memberCol('Hội viên'),
      { key: 'type', header: 'Loại phiếu', sortValue: (t) => t.type, render: (t) => TICKET_LABEL[t.type] },
      feeCol('Số tiền'), reasonCol('Lý do'), byCol, atCol, statusCol,
      {
        key: 'act',
        header: '',
        className: 'actions',
        render: (t) => t.status === 'pending' && canApprove ? (
          <>
            <Button small variant="primary" disabled={busyId === t.id} onClick={() => approve(t)}>Duyệt</Button>
            <Button small variant="danger" disabled={busyId === t.id} onClick={() => setRejecting(t)}>Từ chối</Button>
          </>
        ) : null,
      },
    ],
  }
  const tabs = (canApprove ? ['freeze', 'transfer', 'upgrade', 'other'] : ['freeze', 'transfer', 'upgrade']) as Tab[]

  return (
    <>
      <PageHeader title="Phiếu bảo lưu, chuyển nhượng, nâng cấp" sub="Phiếu bảo lưu, chuyển nhượng, nâng cấp áp dụng ngay khi lập." action={canCreate && tab !== 'other' ? <Button variant="primary" onClick={() => setCreating(true)}>Lập phiếu {TAB_LABEL[tab].toLowerCase()}</Button> : undefined} />
      <Panel title={`Phiếu ${TAB_LABEL[tab].toLowerCase()}`} count={`${rows.length} phiếu`} flush>
        <div style={{ padding: '10px 14px', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Segmented ariaLabel="Loại phiếu" options={tabs.map((t) => ({ value: t, label: TAB_LABEL[t] }))} value={tab} onChange={setTab} />
          {tab === 'other' && <Segmented ariaLabel="Lọc theo trạng thái" options={FILTERS} value={status} onChange={setStatus} />}
        </div>
        <DataTable columns={COLS[tab]} rows={rows} rowKey={(t) => t.id} defaultSort={{ key: 'at', dir: 'desc' }} loading={loading} error={error} emptyText="Không có phiếu" itemLabel="phiếu" />
      </Panel>
      {creating && tab === 'transfer' && <TransferModal onClose={() => setCreating(false)} onDone={(t) => { setCreating(false); setSignFor(t); load() }} />}
      {creating && tab !== 'other' && tab !== 'transfer' && <TicketModal type={tab} onClose={() => setCreating(false)} onDone={(t) => { setCreating(false); setSignFor(t); load() }} />}
      {signFor && <TicketSignModal ticket={signFor} onClose={() => { setSignFor(null); load() }} onSigned={() => { setSignFor(null); load() }} onProgress={load} />}
      {viewDoc && <TicketDocModal doc={viewDoc.doc} mode={viewDoc.mode} onClose={() => setViewDoc(null)} />}
      {rejecting && (
        <FormDialog
          title="Từ chối phiếu"
          reasonLabel="Lý do từ chối"
          confirmLabel="Từ chối"
          danger
          error={rejErr}
          busy={rejBusy}
          onClose={() => { setRejecting(null); setRejErr('') }}
          onSubmit={async (reason) => {
            setRejBusy(true)
            setRejErr('')
            try {
              await api.post(`/tickets/${rejecting.id}/reject`, { reason })
              toast('Đã từ chối phiếu')
              setRejecting(null)
              await load()
            } catch (e) {
              setRejErr(apiError(e).message)
            } finally {
              setRejBusy(false)
            }
          }}
        />
      )}
    </>
  )
}
