import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { Button, Field, Panel, useToast } from './ui'

const LABEL: Record<string, string> = { new_contract: 'Đăng ký gói mới', payment_due: 'Nhắc thanh toán', expiring: 'Nhắc hết hạn', pt_signed: 'Khách ký xác nhận buổi PT' }
interface Mem { id: string; name: string; code: string; phone: string }

export default function ZnsManualSend() {
  const toast = useToast()
  const [events, setEvents] = useState<{ key: string; template_id: string }[]>([])
  const [event, setEvent] = useState('')
  const [q, setQ] = useState('')
  const [list, setList] = useState<Mem[]>([])
  const [mems, setMems] = useState<Mem[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<{ data: { events: Record<string, { template_id: string }> } }>('/zalo/config').then((r) => {
      const rows = Object.entries(r.data.data.events).filter(([, v]) => v.template_id).map(([key, v]) => ({ key, template_id: v.template_id }))
      setEvents(rows)
      setEvent((cur) => cur || rows[0]?.key || '')
    }).catch(() => {})
  }, [])

  useEffect(() => {
    const k = q.trim()
    if (!k) { setList([]); return }
    const t = setTimeout(() => {
      api.get<{ data: Mem[] }>('/members', { params: { q: k, limit: 6 } }).then((r) => setList(r.data.data)).catch(() => setList([]))
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  const cur = events.find((e) => e.key === event)

  const send = async () => {
    if (!cur || mems.length === 0) return
    setBusy(true)
    let ok = 0
    const bad: string[] = []
    for (const m of mems) {
      try {
        const { data } = await api.post<{ data: { status: string; error?: string } }>('/zalo/send', { event: cur.key, member_id: m.id })
        if (data.data.status === 'sent') ok++
        else bad.push(`${m.name} (${data.data.error ?? data.data.status})`)
      } catch (e) {
        bad.push(`${m.name} (${apiError(e).message})`)
      }
    }
    setBusy(false)
    toast(bad.length === 0 ? `Đã gửi ${ok} tin` : `Đã gửi ${ok}, lỗi ${bad.length}: ${bad.join('; ')}`)
    if (bad.length === 0) setMems([])
  }

  return (
    <Panel title="Gửi Zalo ZNS thủ công">
      <div style={{ display: 'grid', gap: 4 }}>
        {events.length === 0 ? <p className="cell-sub">Chưa có sự kiện nào có mã mẫu tin. Nhập mã mẫu tin ở phần Tin nhắn ZNS trước.</p> : (
          <>
            <Field label="Mẫu tin" htmlFor="zm-ev">
              <div className="bot-row">
                <select id="zm-ev" className="input" value={event} onChange={(e) => setEvent(e.target.value)}>
                  {events.map((e) => <option key={e.key} value={e.key}>{LABEL[e.key] ?? e.key}</option>)}
                </select>
              </div>
            </Field>
            <Field label="Hội viên (chọn được nhiều người)" htmlFor="zm-mem">
              <>
                {mems.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                    {mems.map((m) => (
                      <span key={m.id} className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', border: '1px solid var(--line)', borderRadius: 999 }}>
                        {m.name} - {m.phone}
                        <button type="button" aria-label={`Bỏ ${m.name}`} style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0 }} onClick={() => setMems((l) => l.filter((x) => x.id !== m.id))}>×</button>
                      </span>
                    ))}
                  </div>
                )}
                <input id="zm-mem" className="input" placeholder="Tìm tên, mã hoặc số điện thoại để thêm" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
                {list.length > 0 && (
                  <div style={{ border: '1px solid var(--line)', borderRadius: 8, marginTop: 4, overflow: 'hidden' }}>
                    {list.filter((m) => !mems.some((x) => x.id === m.id)).map((m) => (
                      <button key={m.id} type="button" className="btn" style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, borderRadius: 0 }} onClick={() => { setMems((l) => [...l, m]); setQ(''); setList([]) }}>
                        {m.name} - {m.code} - {m.phone}
                      </button>
                    ))}
                  </div>
                )}
              </>
            </Field>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button type="button" variant="primary" disabled={mems.length === 0 || busy} onClick={send}>{busy ? 'Đang gửi...' : mems.length > 1 ? `Gửi (${mems.length})` : 'Gửi'}</Button>
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}
