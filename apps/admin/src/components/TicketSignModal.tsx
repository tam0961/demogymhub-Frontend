import { useEffect, useRef, useState } from 'react'
import { apiError } from '../lib/errors'
import { getIpadSession, setIpadStage } from '../lib/ipad'
import { loadTicketDoc, signTicket } from '../lib/ticketDoc'
import { TICKET_LABEL } from '../lib/tickets'
import { useBranch } from '../context/BranchContext'
import { useToast } from './Toast'
import { Modal } from './Modal'
import { IpadPairBox, useBranchIpad } from './IpadPairBox'
import { Button } from './ui'
import type { Ticket } from '../types'

type Doc = Awaited<ReturnType<typeof loadTicketDoc>>

export function TicketSignModal({ ticket, onClose, onSigned }: { ticket: Ticket; onClose: () => void; onSigned: () => void }) {
  const toast = useToast()
  const { branchId: current } = useBranch()
  const [doc, setDoc] = useState<Doc | null>(null)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const branch = doc?.branchId ?? current ?? ''
  const { token, loaded, refresh } = useBranchIpad(doc ? branch : '')
  const done = useRef(false)
  const label = TICKET_LABEL[ticket.type].toLowerCase()

  useEffect(() => {
    let alive = true
    loadTicketDoc(ticket).then((d) => { if (alive) setDoc(d) }).catch((e) => { if (alive) setErr(apiError(e).message) })
    return () => { alive = false }
  }, [ticket])

  useEffect(() => {
    if (!token || !doc) return
    setIpadStage(token, 'sign', { title: ticket.type === 'freeze' ? 'PHIẾU BẢO LƯU HỢP ĐỒNG' : `Phiếu ${label}`, rows: doc.rows, docHtml: doc.main, consent: 'Tôi đã đọc và xác nhận nội dung phiếu' }).catch(() => {})
    const id = window.setInterval(() => {
      getIpadSession(token).then(async (r) => {
        if (r.stage !== 'signed' || !r.signature || done.current) return
        done.current = true
        window.clearInterval(id)
        setSaving(true)
        try {
          const res = await signTicket(ticket, r.signature)
          toast(res.emailed ? `Đã ký, lưu PDF và gửi mail tới ${res.to}` : 'Đã ký và lưu PDF. Khách chưa có email nên chưa gửi mail', false)
          setIpadStage(token, 'idle', null).catch(() => {})
          onSigned()
        } catch (e) {
          done.current = false
          setSaving(false)
          setErr(apiError(e).message || 'Không lưu được chữ ký')
        }
      }).catch(() => {})
    }, 2000)
    return () => {
      window.clearInterval(id)
      if (!done.current) setIpadStage(token, 'idle', null).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, doc])

  return (
    <Modal title={`Khách ký xác nhận phiếu ${label} ${ticket.contract_code}`} size="xl" onClose={onClose} footer={<Button onClick={onClose} disabled={saving}>Ký sau</Button>}>
      <div style={{ minHeight: 360 }}>
        <div className="sign-wait">
          <div className="sign-ico" aria-hidden="true">✍</div>
          <h3>Mở iPad cho khách ký xác nhận</h3>
          <p>Khách ký trên iPad, hệ thống tự lưu phiếu thành file PDF và gửi mail cho khách. Chưa ký thì bấm "Ký xác nhận" ở dòng phiếu để ký sau.</p>
        </div>
        {err && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        {!loaded || !doc ? <p className="hint-muted">Đang kiểm tra iPad...</p> : <IpadPairBox branchId={branch} token={token} onChanged={refresh} />}
        {token && doc && <p className="hint-muted" style={{ marginTop: 8 }}>{saving ? 'Đã nhận chữ ký, đang lưu PDF và gửi mail...' : 'Đã gửi lên iPad quầy, đang chờ khách ký...'}</p>}
      </div>
    </Modal>
  )
}
