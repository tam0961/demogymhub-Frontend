import { useEffect, useRef, useState } from 'react'
import { apiError } from '../lib/errors'
import { getIpadSession, setIpadStage } from '../lib/ipad'
import { loadTicketDoc, signTicket, type SignParty } from '../lib/ticketDoc'
import { TICKET_LABEL } from '../lib/tickets'
import { useBranch } from '../context/BranchContext'
import { useToast } from './Toast'
import { Modal } from './Modal'
import { IpadPairBox, useBranchIpad } from './IpadPairBox'
import { Button, Chip } from './ui'
import type { Ticket } from '../types'

type Doc = Awaited<ReturnType<typeof loadTicketDoc>>

const PARTY_LABEL: Record<SignParty, string> = { transferor: 'Bên chuyển nhượng', receiver: 'Bên nhận chuyển nhượng' }

export function TicketSignModal({ ticket, onClose, onSigned, onProgress }: { ticket: Ticket; onClose: () => void; onSigned: () => void; onProgress?: () => void }) {
  const toast = useToast()
  const { branchId: current } = useBranch()
  const [doc, setDoc] = useState<Doc | null>(null)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const branch = doc?.branchId ?? current ?? ''
  const { token, loaded, refresh } = useBranchIpad(doc ? branch : '')
  const done = useRef(false)
  const isTransfer = ticket.type === 'transfer'
  const [signedParties, setSignedParties] = useState<SignParty[]>((ticket.signed_parties ?? []).map((x) => x.party))
  const [party, setParty] = useState<SignParty | null>(null)
  const [finished, setFinished] = useState(false)
  const to = (ticket.payload as { to_member?: { name?: string } } | null)?.to_member?.name
  const names: Record<SignParty, string> = { transferor: ticket.member_name, receiver: to ?? '-' }
  const label = TICKET_LABEL[ticket.type].toLowerCase()

  useEffect(() => {
    let alive = true
    loadTicketDoc(ticket).then((d) => { if (alive) setDoc(d) }).catch((e) => { if (alive) setErr(apiError(e).message) })
    return () => { alive = false }
  }, [ticket])

  useEffect(() => {
    if (!token || !doc || (isTransfer && !party)) return
    setIpadStage(token, 'sign', { title: ticket.type === 'freeze' ? 'PHIẾU BẢO LƯU HỢP ĐỒNG' : isTransfer ? `Phiếu ${label} - ${PARTY_LABEL[party!]} ký` : `Phiếu ${label}`, rows: doc.rows, docHtml: doc.main, consent: 'Tôi đã đọc và xác nhận nội dung phiếu' }).catch(() => {})
    const id = window.setInterval(() => {
      getIpadSession(token).then(async (r) => {
        if (r.stage !== 'signed' || !r.signature || done.current) return
        done.current = true
        window.clearInterval(id)
        setSaving(true)
        try {
          const res = await signTicket(ticket, r.signature, party ?? undefined)
          setIpadStage(token, 'idle', null).catch(() => {})
          if (isTransfer && !res.signed) {
            toast(`${PARTY_LABEL[party!]} đã ký. Còn chờ ${PARTY_LABEL[res.waiting_for ?? 'receiver'].toLowerCase()} ký`, false)
            setSignedParties((p) => [...p, party!])
            setParty(null)
            done.current = false
            setSaving(false)
            onProgress?.()
            return
          }
          toast(res.emailed ? `Đã ký, lưu PDF và gửi mail tới ${res.to}` : 'Đã ký và lưu PDF. Khách chưa có email nên chưa gửi mail', false)
          if (isTransfer) {
            setSignedParties(['transferor', 'receiver'])
            setParty(null)
            setFinished(true)
            done.current = false
            setSaving(false)
            onProgress?.()
            return
          }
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
  }, [token, doc, party])

  return (
    <Modal title={`Khách ký xác nhận phiếu ${label} ${ticket.contract_code}`} size="xl" onClose={onClose} footer={isTransfer && party ? <Button onClick={() => setParty(null)} disabled={saving}>Quay lại</Button> : <Button onClick={isTransfer && finished ? onSigned : onClose} disabled={saving}>{isTransfer ? 'Đóng' : 'Ký sau'}</Button>}>
      <div style={{ minHeight: 360 }}>
        {isTransfer && !party && (
          <div>
            <p className="hint-muted" style={{ marginBottom: 12 }}>{finished ? 'Hai bên đã ký xong, phiếu đã lưu thành PDF và gửi mail nếu khách có email.' : 'Hai bên có thể ký ở hai thời điểm khác nhau. Phiếu lưu thành PDF khi cả hai bên đã ký. Bấm Đóng để ký sau.'}</p>
            {(['transferor', 'receiver'] as SignParty[]).map((p) => (
              <div key={p} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px', border: '1px solid var(--line)', borderRadius: 10, marginBottom: 8 }}>
                <div><b>{PARTY_LABEL[p]}</b><div className="cell-sub">{names[p]}</div></div>
                {signedParties.includes(p) ? <Chip tone="ok">Đã ký</Chip> : <Button variant="primary" onClick={() => setParty(p)}>Ký ngay</Button>}
              </div>
            ))}
          </div>
        )}
        {(!isTransfer || party) && <>
        <div className="sign-wait">
          <div className="sign-ico" aria-hidden="true">✍</div>
          <h3>{isTransfer ? `Mở iPad cho ${PARTY_LABEL[party!].toLowerCase()} ký` : 'Mở iPad cho khách ký xác nhận'}</h3>
          <p>Khách ký trên iPad, hệ thống tự lưu phiếu thành file PDF và gửi mail cho khách. Chưa ký thì bấm "Ký xác nhận" ở dòng phiếu để ký sau.</p>
        </div>
        {err && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        {!loaded || !doc ? <p className="hint-muted">Đang kiểm tra iPad...</p> : <IpadPairBox branchId={branch} token={token} onChanged={refresh} />}
        {token && doc && <p className="hint-muted" style={{ marginTop: 8 }}>{saving ? 'Đã nhận chữ ký, đang lưu...' : 'Đã gửi lên iPad quầy, đang chờ khách ký...'}</p>}
        </>}
      </div>
    </Modal>
  )
}
