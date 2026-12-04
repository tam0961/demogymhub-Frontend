import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../lib/api'
import { MemberProfilePopup } from '../pages/Members'
import { ContractPopup } from '../pages/ContractDetail'

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()

function Popup({ children }: { children: ReactNode }) {
  return createPortal(<div onClick={stop} onMouseDown={stop} onKeyDown={stop}>{children}</div>, document.body)
}

export function MemberLink({ id, contractId, children, className = 'cell-link cell-main', onChanged }: { id?: string | null; contractId?: string | null; children: ReactNode; className?: string; onChanged?: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!id && !contractId) return <span className={className.replace('cell-link', '').trim()}>{children}</span>
  const click = async (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    if (id) return setOpenId(id)
    setBusy(true)
    try {
      const { data } = await api.get<{ data: { member_id: string } }>(`/contracts/${contractId}`)
      setOpenId(data.data.member_id)
    } catch { /* contract not readable */ } finally { setBusy(false) }
  }
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={click}>{children}</button>
      {openId && <Popup><MemberProfilePopup id={openId} onClose={() => setOpenId(null)} onChanged={onChanged} /></Popup>}
    </>
  )
}

export function ContractLink({ id, children, className = 'cell-link', onChanged }: { id?: string | null; children: ReactNode; className?: string; onChanged?: () => void }) {
  const [open, setOpen] = useState(false)
  if (!id) return <span>{children}</span>
  return (
    <>
      <button type="button" className={className} onClick={(e) => { e.stopPropagation(); setOpen(true) }}>{children}</button>
      {open && <Popup><ContractPopup id={id} onClose={() => setOpen(false)} onChanged={onChanged} /></Popup>}
    </>
  )
}
