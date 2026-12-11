import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { METHODS, METHOD_LABEL, fmtDate } from '../lib/format'
import { FREEZE_PRESETS, TICKET_LABEL, addDaysISO, addMonthsISO, buildTicketBody, canSubmitTicket, createUrl, daysBetween, feeText, needsPackage, quoteParams, quoteUrl, todayVN, type FreezePreset, type TicketQuote, type TicketType } from '../lib/tickets'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { useToast } from './Toast'
import { Modal } from './Modal'
import { Button, Chip, Field, Input, MoneyInput, Select, Textarea } from './ui'
import { PackageOptions } from './PackageOptions'
import type { Contract, ListResp, PayMethod, Pkg, Ticket } from '../types'

interface Props { type: TicketType; contract?: Contract; onClose: () => void; onDone: (t: Ticket) => void }

export function PickCustomer({ onPick }: { onPick: (c: Contract) => void }) {
  const { branchId } = useBranch()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Contract[]>([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      setLoading(true)
      const get = (status: string) => api.get<ListResp<Contract>>('/contracts', { params: { q: q.trim() || undefined, status, branch_id: branchId ?? undefined, limit: 20 } })
      Promise.all([get('active'), get('frozen')])
        .then(([a, f]) => { if (alive) { setRows([...a.data.data, ...f.data.data]); setErr('') } })
        .catch((e) => { if (alive) setErr(apiError(e).message) })
        .finally(() => { if (alive) setLoading(false) })
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [q, branchId])
  return (
    <Field label="Khách hàng" htmlFor="tk-cust" hint="Tìm theo tên, mã hội viên hoặc mã hợp đồng." full>
      <Input id="tk-cust" type="search" autoFocus placeholder="Tìm khách" value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <div className="form-error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
      <div style={{ marginTop: 8, maxHeight: 260, overflowY: 'auto' }}>
        {loading && rows.length === 0 ? <div className="hint-muted">Đang tải...</div> : rows.length === 0 ? <div className="hint-muted">Không có hợp đồng đang diễn ra</div> : rows.map((c) => (
          <button key={c.id} type="button" className="cell-link" style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 4px' }} onClick={() => onPick(c)}>
            <b>{c.member.name}</b> <span className="hint-muted">{c.member.code}</span>
            <div className="cell-sub">{c.package.name} - {c.code}{c.status === 'frozen' ? ' (đang bảo lưu)' : ''}</div>
          </button>
        ))}
      </div>
    </Field>
  )
}

export function TicketModal({ type, contract: preset, onClose, onDone }: Props) {
  const toast = useToast()
  const { user } = useAuth()
  const [contract, setContract] = useState<Contract | null>(preset ?? null)
  const [pkgs, setPkgs] = useState<Pkg[]>([])
  const [pkgId, setPkgId] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [branchId, setBranchId] = useState('')
  const [reason, setReason] = useState('')
  const [start, setStart] = useState(todayVN())
  const [fzPreset, setFzPreset] = useState<FreezePreset>('6m')
  const [customUntil, setCustomUntil] = useState('')
  const [paid, setPaid] = useState('')
  const [method, setMethod] = useState<PayMethod>('cash')
  const [quote, setQuote] = useState<TicketQuote | null>(null)
  const [qErr, setQErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const today = todayVN()
  const presetMonths = FREEZE_PRESETS.find((x) => x.key === fzPreset)?.months ?? 0
  const until = type !== 'freeze' ? '' : fzPreset === 'other' ? customUntil : addMonthsISO(start, presetMonths)
  const days = until && start ? daysBetween(start, until) : 0
  const daysLeft = contract?.end_date ? Math.max(0, daysBetween(today, contract.end_date)) : null
  const otherBranches = useMemo(() => (user?.branches ?? []).filter((b) => b.id !== contract?.branch_id), [user, contract?.branch_id])

  const pick = (c: Contract) => {
    setContract(c)
    setPkgId('')
    setCustomUntil('')
    setQuote(null)
    setQErr('')
    setErr('')
  }

  useEffect(() => {
    if (!contract || type !== 'upgrade') return
    let alive = true
    api.get<ListResp<Pkg>>('/packages', { params: { branch_id: contract.branch_id, active: true, limit: 200 } })
      .then((r) => {
        if (!alive) return
        const sameKind = (c: string) => (c === 'member') === (contract.package.category === 'member')
        setPkgs(r.data.data.filter((p) => p.active && !p.bundle_only && p.id !== contract.package_id && (!p.branch_id || p.branch_id === contract.branch_id) && sameKind(p.category)))
      })
      .catch(() => { if (alive) setPkgs([]) })
    return () => { alive = false }
  }, [contract, type])

  useEffect(() => {
    if (!contract) return
    if (needsPackage(type) && !pkgId) return
    if (type === 'freeze' && (days < 1 || days > 731)) { setQuote(null); return }
    let alive = true
    const t = setTimeout(() => {
      api.get<{ data: TicketQuote }>(quoteUrl(contract.id), { params: quoteParams(type, pkgId, until, start, fzPreset) })
        .then((r) => { if (alive) { setQuote(r.data.data); setQErr('') } })
        .catch((e) => { if (alive) { setQuote(null); setQErr(apiError(e).message) } })
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [contract, type, pkgId, until, days, start, fzPreset])

  const ready = !!contract && canSubmitTicket(type, { package_id: pkgId, phone, name, branch_id: branchId, reason, until: days >= 1 && days <= 731 ? until : '' }, quote)
  const fee = quote?.fee ?? 0
  useEffect(() => { setPaid(type === 'freeze' && fee > 0 ? String(fee) : '') }, [fee, type])

  const submit = async () => {
    if (!contract || !quote) return
    setBusy(true)
    setErr('')
    try {
      const body = buildTicketBody({
        type,
        package_id: pkgId,
        to_member: { phone: phone.trim(), name: name.trim() },
        branch_id: branchId,
        until: until || undefined,
        from: type === 'freeze' ? start : undefined,
        preset: type === 'freeze' ? fzPreset : undefined,
        reason,
        paid: fee > 0 ? Number(paid.replace(/\D/g, '')) || 0 : 0,
        method,
      })
      const { data } = await api.post<{ data: { ticket: Ticket } }>(createUrl(contract.id), body)
      toast(`Đã lập phiếu ${TICKET_LABEL[type].toLowerCase()}`)
      onDone(data.data.ticket)
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Lập phiếu ${TICKET_LABEL[type].toLowerCase()}`}
      className={type === 'freeze' ? 'modal-fixed' : ''}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Đóng</Button>
          <Button variant="primary" onClick={submit} disabled={busy || !ready}>{busy ? 'Đang lập...' : 'Lập phiếu'}</Button>
        </>
      }
    >
      <div className="form-grid">
        {!contract ? <PickCustomer onPick={pick} /> : (
          <div className="full" style={{ gridColumn: '1 / -1', background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <div>
                <b>{contract.member.name}</b> <span className="hint-muted">{contract.member.code}{contract.member.phone ? ` - ${contract.member.phone}` : ''}</span>
                <div>{contract.package.name} <Chip tone={contract.status === 'frozen' ? 'warn' : 'ok'}>{contract.status === 'frozen' ? 'Đang bảo lưu' : 'Đang diễn ra'}</Chip></div>
                <div className="cell-sub">{contract.code} - {fmtDate(contract.start_date)} đến {fmtDate(contract.end_date)}{type === 'freeze' && daysLeft != null ? ` - còn ${daysLeft} ngày` : ''}</div>
              </div>
              {!preset && <Button small onClick={() => setContract(null)} disabled={busy}>Đổi khách</Button>}
            </div>
          </div>
        )}

        {contract && type === 'freeze' && (
          <>
            <Field label="Ngày bắt đầu bảo lưu" htmlFor="tk-start">
              <Input id="tk-start" type="date" min={today} value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Thời hạn bảo lưu" htmlFor="tk-preset" hint={until && days > 0 ? `Bảo lưu ${days} ngày, đến ${fmtDate(until)}.` : 'Chọn ngày bảo lưu đến.'}>
              <Select id="tk-preset" value={fzPreset} onChange={(e) => setFzPreset(e.target.value as FreezePreset)}>
                {FREEZE_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label} - phí {new Intl.NumberFormat('vi-VN').format(p.fee)} ₫</option>)}
              </Select>
            </Field>
            {fzPreset === 'other' && (
              <Field label="Bảo lưu đến ngày" htmlFor="tk-until" full>
                <Input id="tk-until" type="date" min={addDaysISO(start || today, 1)} value={customUntil} onChange={(e) => setCustomUntil(e.target.value)} />
              </Field>
            )}
          </>
        )}

        {contract && type === 'upgrade' && (
          <Field label="Gói mới" htmlFor="tk-pkg" full>
            <Select id="tk-pkg" value={pkgId} onChange={(e) => setPkgId(e.target.value)}>
              <option value="">Chọn gói</option>
              <PackageOptions pkgs={pkgs} skip={[]} />
            </Select>
          </Field>
        )}

        {contract && type === 'transfer' && (
          <>
            <Field label="Số điện thoại người nhận" htmlFor="tk-phone" hint="Chưa có hồ sơ thì hệ thống tạo hội viên mới.">
              <Input id="tk-phone" inputMode="tel" placeholder="0903123456" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Họ tên người nhận" htmlFor="tk-name">
              <Input id="tk-name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </>
        )}

        {contract && type === 'branch_change' && (
          <Field label="Chi nhánh mới" htmlFor="tk-branch" full>
            <Select id="tk-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">Chọn chi nhánh</option>
              {otherBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        )}

        {contract && (
          <Field label={type === 'freeze' ? 'Lý do bảo lưu' : type === 'cancel' ? 'Lý do hủy' : 'Ghi chú'} htmlFor="tk-reason" full>
            <Textarea id="tk-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </div>

      {qErr && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{qErr}</div>}

      {quote && type !== 'freeze' && (
        <div className="pending-box" role="status" style={{ marginTop: 12 }}>
          <b className={quote.fee < 0 ? 'text-bad' : ''}>{feeText(quote.fee)}</b>
          <div className="cell-sub">
            {quote.new_end_date && <>Hết hạn mới: {fmtDate(quote.new_end_date)}. </>}
            {quote.new_sessions_total != null && <>Số buổi: {quote.new_sessions_left ?? quote.new_sessions_total}/{quote.new_sessions_total}. </>}
            {quote.note}
          </div>
        </div>
      )}
      {quote && type === 'freeze' && (
        <div className="pending-box" role="status" style={{ marginTop: 12 }}>
          <b>{feeText(quote.fee)}.</b> Dừng tính ngày từ {fmtDate(start)} đến {fmtDate(until)}, bấm "Kích hoạt lại" thì chạy tiếp {daysLeft ?? 0} ngày còn lại.
        </div>
      )}

      {quote && fee > 0 && (
        <div className="form-grid" style={{ marginTop: 12 }}>
          <Field label="Thu ngay" htmlFor="tk-paid" hint="Thiếu thì thành công nợ.">
            <MoneyInput id="tk-paid" placeholder="0 ₫" value={paid} onValueChange={setPaid} />
          </Field>
          <Field label="Hình thức" htmlFor="tk-method">
            <Select id="tk-method" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
            </Select>
          </Field>
        </div>
      )}

      {err && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
    </Modal>
  )
}
