import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { Modal } from './Modal'
import { Button, Field } from './ui'

const key = (id: string) => `stats-unlocked:${id}`
export const clearStatsUnlock = (id: string) => sessionStorage.removeItem(key(id))

export function StatsGate({ userId, children }: { userId: string; children: ReactNode }) {
  const nav = useNavigate()
  const [ok, setOk] = useState(() => sessionStorage.getItem(key(userId)) === '1')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  if (ok) return <>{children}</>

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await api.post('/me/stats-passcode/verify', { passcode: code })
      sessionStorage.setItem(key(userId), '1')
      setOk(true)
    } catch (x) {
      setErr(apiError(x).message)
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Nhập passcode để xem thống kê"
      onClose={() => nav('/', { replace: true })}
      footer={
        <>
          <Button onClick={() => nav('/', { replace: true })}>Hủy</Button>
          <Button variant="primary" type="submit" form="stats-gate-form" disabled={code.length !== 6 || busy}>{busy ? 'Đang kiểm tra...' : 'Mở khóa'}</Button>
        </>
      }
    >
      <form id="stats-gate-form" className="stack" onSubmit={submit}>
        {err && <div className="form-error" role="alert">{err}</div>}
        <Field label="Passcode 6 số" htmlFor="stats-pass">
          <input
            id="stats-pass"
            className="input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </Field>
      </form>
    </Modal>
  )
}
