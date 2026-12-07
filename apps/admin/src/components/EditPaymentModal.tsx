import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { METHODS, METHOD_LABEL, parseMoney } from '../lib/format'
import { useBranch } from '../context/BranchContext'
import { Modal } from './Modal'
import { useToast } from './Toast'
import { Button, Field, Input, MoneyInput, Select } from './ui'
import type { PayMethod, Payment } from '../types'

const vnDate = (iso: string) => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10)

export function EditPaymentModal({ payment, onClose, onSaved }: { payment: Payment; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const { branchId } = useBranch()
  const date0 = vnDate(payment.confirmed_at ?? payment.created_at)
  const [method, setMethod] = useState<PayMethod>(payment.method)
  const [amount, setAmount] = useState(String(payment.amount))
  const [date, setDate] = useState(date0)
  const [collectorId, setCollectorId] = useState(payment.created_by ?? '')
  const [note, setNote] = useState(payment.note ?? '')
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    api.get<{ data: { id: string; name: string }[] }>('/contracts/sale-staff', { params: { branch_id: branchId ?? undefined } })
      .then((r) => { if (alive) setStaff(r.data.data) })
      .catch(() => { if (alive) setStaff([]) })
    return () => { alive = false }
  }, [branchId])
  const staffList = payment.created_by && !staff.some((u) => u.id === payment.created_by) ? [{ id: payment.created_by, name: payment.created_by_name ?? 'Nhân viên hiện tại' }, ...staff] : staff

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const money = parseMoney(amount)
    if (!(money > 0)) { setErr('Số tiền phải lớn hơn 0'); return }
    const body: Record<string, unknown> = {}
    if (method !== payment.method) body.method = method
    if (money !== payment.amount) body.amount = money
    if (date !== date0) body.date = date
    if (collectorId && collectorId !== payment.created_by) body.collector_user_id = collectorId
    if (note.trim() !== (payment.note ?? '')) body.note = note.trim() || null
    if (Object.keys(body).length === 0) { onClose(); return }
    setBusy(true)
    setErr('')
    try {
      await api.patch(`/payments/${payment.id}`, body)
      toast('Đã sửa phiếu thu')
      onSaved()
      onClose()
    } catch (x) {
      setErr(apiError(x).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Sửa phiếu thu" onClose={onClose} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" type="submit" form="edit-pay-form" disabled={busy}>Lưu</Button></>}>
      <form id="edit-pay-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Số tiền" htmlFor="ep-amount" required><MoneyInput id="ep-amount" required value={amount} onValueChange={setAmount} /></Field>
          <Field label="Hình thức" htmlFor="ep-method">
            <Select id="ep-method" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
            </Select>
          </Field>
          <Field label="Ngày thu" htmlFor="ep-date"><Input id="ep-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Nhân viên thu" htmlFor="ep-staff">
            <Select id="ep-staff" value={collectorId} onChange={(e) => setCollectorId(e.target.value)}>
              <option value="">Giữ nguyên</option>
              {staffList.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </Field>
          <Field label="Ghi chú" htmlFor="ep-note" full><Input id="ep-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        {err && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{err}</div>}
      </form>
    </Modal>
  )
}
