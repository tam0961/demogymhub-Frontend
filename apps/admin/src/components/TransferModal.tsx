import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { METHODS, METHOD_LABEL, fmtDate, fmtMoney } from '../lib/format'
import { buildTicketBody, createUrl, daysBetween, quoteUrl, todayVN, type TicketQuote } from '../lib/tickets'
import { useToast } from './Toast'
import { Modal } from './Modal'
import { PickCustomer } from './TicketModal'
import { Button, Chip, Field, Input, Select } from './ui'
import type { Contract, ListResp, Member, PayMethod, Ticket } from '../types'

interface Props { contract?: Contract; onClose: () => void; onDone: (t: Ticket) => void }

const box = { background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' } as const
const step = { display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 } as const
const num = { width: 22, height: 22, borderRadius: 11, background: 'var(--brand)', color: 'var(--brand-ink)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 } as const
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function TransferModal({ contract: preset, onClose, onDone }: Props) {
  const [picked, setPicked] = useState<Contract | null>(preset ?? null)
  const [pickErr, setPickErr] = useState('')
  if (picked) return <TransferForm contract={picked} onClose={onClose} onDone={onDone} />
  return (
    <Modal title="Chuyển nhượng hợp đồng" onClose={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <PickCustomer onPick={(c) => {
        if (c.package.category === 'pt_1on1' || c.package.category === 'pt_1on2') setPickErr('Gói PT 1:1 và 1:2 không được chuyển nhượng')
        else { setPickErr(''); setPicked(c) }
      }} />
      {pickErr && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{pickErr}</div>}
    </Modal>
  )
}

function TransferForm({ contract, onClose, onDone }: Props & { contract: Contract }) {
  const toast = useToast()
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [dob, setDob] = useState('')
  const [idNumber, setIdNumber] = useState('')
  const [address, setAddress] = useState('')
  const [email, setEmail] = useState('')
  const [found, setFound] = useState<Member | null>(null)
  const [looking, setLooking] = useState(false)
  const [quote, setQuote] = useState<TicketQuote | null>(null)
  const [qErr, setQErr] = useState('')
  const [method, setMethod] = useState<PayMethod>('cash')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const phoneOk = /^0\d{9}$/.test(phone.trim())
  const daysLeft = contract.end_date ? Math.max(0, daysBetween(todayVN(), contract.end_date)) : null
  const fee = quote?.fee ?? 0

  useEffect(() => {
    api.get<{ data: TicketQuote }>(quoteUrl(contract.id), { params: { type: 'transfer' } })
      .then((r) => { setQuote(r.data.data); setQErr('') })
      .catch((e) => setQErr(apiError(e).message))
  }, [contract.id])

  useEffect(() => {
    setFound(null)
    if (!phoneOk) return
    let alive = true
    setLooking(true)
    const t = setTimeout(() => {
      api.get<ListResp<Member>>('/members', { params: { q: phone.trim(), branch_id: contract.branch_id, limit: 5 } })
        .then((r) => {
          if (!alive) return
          const m = r.data.data.find((x) => x.phone === phone.trim()) ?? null
          setFound(m)
          if (m) { setName(m.name); if (m.email) setEmail(m.email); if (m.dob) setDob(m.dob.slice(0, 10)) }
        })
        .catch(() => { if (alive) setFound(null) })
        .finally(() => { if (alive) setLooking(false) })
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [phone, phoneOk, contract.branch_id])

  const sameMember = !!found && found.id === contract.member_id
  const complete = phoneOk && name.trim().length >= 2 && !!dob && idNumber.trim().length >= 6 && address.trim().length >= 5 && EMAIL_RE.test(email.trim())
  const ready = complete && !!quote && agree && !sameMember

  const submit = async () => {
    setBusy(true)
    setErr('')
    try {
      const body = buildTicketBody({
        type: 'transfer',
        to_member: { ...(found ? { member_id: found.id } : {}), phone: phone.trim(), name: name.trim(), dob, id_number: idNumber.trim(), address: address.trim(), email: email.trim() },
        paid: fee,
        method,
      })
      const { data } = await api.post<{ data: { ticket: Ticket } }>(createUrl(contract.id), body)
      toast('Đã lập phiếu chuyển nhượng và phiếu thu phí chuyển nhượng')
      onDone(data.data.ticket)
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Chuyển nhượng hợp đồng"
      size="large"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Đóng</Button>
          <Button variant="primary" onClick={submit} disabled={busy || !ready}>{busy ? 'Đang lập...' : 'Lập phiếu và thu phí'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <div className="full" style={{ gridColumn: '1 / -1', ...step }}><span style={num}>1</span>Gói tập chuyển đi</div>
        <div className="full" style={{ gridColumn: '1 / -1', ...box }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <b>{contract.member.name}</b> <span className="hint-muted">{contract.member.code}{contract.member.phone ? ` - ${contract.member.phone}` : ''}</span>
              <div>{contract.package.name} <Chip tone={contract.status === 'frozen' ? 'warn' : 'ok'}>{contract.status === 'frozen' ? 'Đang bảo lưu' : 'Đang diễn ra'}</Chip></div>
            </div>
            <div className="cell-sub" style={{ textAlign: 'right' }}>{contract.code}</div>
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginTop: 8 }}>
            <div><div className="cell-sub">Thời hạn</div><b>{fmtDate(contract.start_date)} - {fmtDate(contract.end_date)}</b></div>
            <div><div className="cell-sub">Còn lại</div><b>{daysLeft == null ? '-' : `${daysLeft} ngày`}{contract.sessions_total != null ? ` / ${contract.sessions_left ?? 0} buổi` : ''}</b></div>
          </div>
        </div>

        <div className="full" style={{ gridColumn: '1 / -1', ...step }}><span style={num}>2</span>Người nhận (điền đầy đủ)</div>
        <Field label="Số điện thoại" htmlFor="tf-phone" hint={!phoneOk ? 'Nhập đủ 10 số.' : looking ? 'Đang tìm hồ sơ...' : undefined}>
          <Input id="tf-phone" inputMode="tel" autoFocus placeholder="0903123456" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="Họ và tên" htmlFor="tf-name">
          <Input id="tf-name" value={name} disabled={!!found} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Ngày sinh" htmlFor="tf-dob">
          <Input id="tf-dob" type="date" max={todayVN()} value={dob} onChange={(e) => setDob(e.target.value)} />
        </Field>
        <Field label="Số CCCD / Hộ chiếu" htmlFor="tf-id">
          <Input id="tf-id" inputMode="numeric" maxLength={20} value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="tf-email">
          <Input id="tf-email" type="email" placeholder="ten@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Địa chỉ liên hệ" htmlFor="tf-address">
          <Input id="tf-address" maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        {phoneOk && !looking && (
          <div className="full" style={{ gridColumn: '1 / -1' }}>
            {sameMember ? <div className="form-error" role="alert">Số điện thoại này là chủ hợp đồng hiện tại.</div>
              : found ? <div className="pending-box pending-box-ok" role="status">Đã có hồ sơ: <b>{found.name}</b> ({found.code}). Gói sẽ chuyển vào hồ sơ này.</div>
              : <div className="pending-box" role="status">Chưa có hồ sơ với số này. Hệ thống tạo hội viên mới khi lập phiếu.</div>}
          </div>
        )}

        <div className="full" style={{ gridColumn: '1 / -1', ...step }}><span style={num}>3</span>Phí chuyển nhượng (thu đủ khi lập phiếu)</div>
        <div className="full" style={{ gridColumn: '1 / -1', ...box, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Phí chuyển nhượng</span>
          <b style={{ fontSize: 18 }}>{quote ? fmtMoney(fee) : '-'}</b>
        </div>
        <Field label="Hình thức thanh toán" htmlFor="tf-method">
          <Select id="tf-method" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
          </Select>
        </Field>
      </div>

      <ul className="hint-muted" style={{ margin: '12px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
        <li>Thời hạn và số buổi còn lại giữ nguyên, bên nhận không được cộng thêm.</li>
        <li>Bên nhận ký hợp đồng mới với phòng tập. Bên chuyển nhượng không còn quyền sử dụng gói.</li>
        <li>Lập xong hệ thống tạo 1 phiếu chuyển nhượng và 1 phiếu thu phí chuyển nhượng. Phí và các khoản đã thanh toán không hoàn trả.</li>
      </ul>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10, cursor: 'pointer' }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 4 }} />
        <span>Hai bên đã được giải thích và đồng ý với các điều khoản trên.</span>
      </label>

      {qErr && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{qErr}</div>}
      {err && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
    </Modal>
  )
}
