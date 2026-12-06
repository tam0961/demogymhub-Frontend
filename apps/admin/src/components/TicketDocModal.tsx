import { useState } from 'react'
import { apiError } from '../lib/errors'
import { emailTicket, printHtml } from '../lib/ticketDoc'
import { TICKET_LABEL } from '../lib/tickets'
import { useToast } from './Toast'
import { Modal } from './Modal'
import { Button } from './ui'
import type { Ticket } from '../types'

export interface TicketDoc { ticket: Ticket; to: string; subject: string; main: string; html: string }


export function TicketDocModal({ doc, mode: first, onClose }: { doc: TicketDoc; mode: 'view' | 'mail'; onClose: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState(first)
  const [sending, setSending] = useState(false)
  const [subject, setSubject] = useState(doc.subject)
  const [err, setErr] = useState('')
  const send = async () => {
    setSending(true)
    setErr('')
    try {
      await emailTicket(doc.ticket, subject.trim(), doc.main)
      toast('Đã gửi mail cho khách')
      onClose()
    } catch (e) {
      setErr(apiError(e).message || 'Không gửi được mail')
    } finally {
      setSending(false)
    }
  }
  const label = TICKET_LABEL[doc.ticket.type].toLowerCase()
  return (
    <Modal
      title={mode === 'mail' ? `Gửi mail phiếu ${label} ${doc.ticket.contract_code}` : `Phiếu ${label} ${doc.ticket.contract_code}`}
      size="receipt"
      onClose={onClose}
      footer={mode === 'mail'
        ? <><Button onClick={onClose} disabled={sending}>Đóng</Button><Button variant="primary" onClick={send} disabled={sending || !doc.to || !subject.trim()}>{sending ? 'Đang gửi...' : 'Gửi mail'}</Button></>
        : <><Button onClick={onClose}>Đóng</Button><Button onClick={() => setMode('mail')}>Gửi mail</Button><Button variant="primary" onClick={() => printHtml(doc.html)}>In phiếu</Button></>}
    >
      {mode === 'mail' && (
        <>
          <dl className="kv" style={{ marginBottom: 12 }}>
            <dt>Gửi tới</dt><dd>{doc.to ? <b>{doc.to}</b> : <span className="text-bad">Hội viên chưa có email, cập nhật hồ sơ trước khi gửi</span>}</dd>
            <dt>Tiêu đề</dt><dd><input className="input" aria-label="Tiêu đề mail" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} /></dd>
            {doc.ticket.signed_at && <><dt>Đính kèm</dt><dd>File PDF phiếu đã ký</dd></>}
          </dl>
          {err && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        </>
      )}
      <iframe className="receipt-frame" title="Phiếu" srcDoc={doc.html} style={{ width: '100%', minHeight: 420 }} />
    </Modal>
  )
}
