import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { daysLeftText, fmtDate, fmtMoney } from '../lib/format'
import { usePermission } from '../context/usePermission'
import { MemberAvatar } from './MemberAvatar'
import { Button, Chip } from './ui'

interface ScanMember {
  id: string; code: string; name: string; phone: string; has_photo: boolean; photo_version: number | null
  package_name: string | null; end_date: string | null; state: 'ok' | 'expired' | 'frozen' | 'not_started' | 'no_package'
  sessions_left: number | null; debt: number
  branch?: { code: string; name: string } | null; contract_id?: string | null; checkin_before?: string | null; last_checkin_at?: string | null; outside_count?: number; outside_at?: string[]
  debt_contract?: { id: string; code: string; amount: number; due_date?: string | null; overdue_days?: number } | null
  pt?: { package_name: string; sessions_left: number | null; sessions_total: number | null; pt_name?: string | null } | null
}
interface ScanItem { id: string; employee_no: string; scanned_at: string; result: 'allowed' | 'denied' | null; reason: string | null; member: ScanMember | null }

const REASON: Record<string, { label: string; tone: 'warn' | 'bad' }> = {
  EXPIRED: { label: 'Hết hạn', tone: 'bad' },
  FROZEN: { label: 'Đang bảo lưu', tone: 'warn' },
  NO_SESSIONS: { label: 'Hết buổi', tone: 'bad' },
  OUTSIDE_HOURS: { label: 'Quá giờ', tone: 'warn' },
  NO_ACTIVE_CONTRACT: { label: 'Chưa có gói', tone: 'bad' },
  WRONG_BRANCH: { label: 'Sai chi nhánh', tone: 'bad' },
}

type Tone = 'ok' | 'warn' | 'bad'

function verdict(it: ScanItem): { label: string; tone: Tone } {
  if (!it.member) return { label: 'Không nhận ra khách', tone: 'bad' }
  if (it.result === 'allowed') return { label: 'Cho vào', tone: 'ok' }
  return REASON[it.reason ?? ''] ?? { label: 'Không cho vào', tone: 'bad' }
}

function packageChip(m: ScanMember): { label: string; tone: Tone } {
  if (m.state === 'expired') return { label: 'Hết hạn', tone: 'bad' }
  if (m.state === 'frozen') return { label: 'Đang bảo lưu', tone: 'warn' }
  if (m.state === 'not_started') return { label: 'Chưa bắt đầu', tone: 'warn' }
  if (m.state === 'no_package') return { label: 'Chưa có gói', tone: 'bad' }
  const left = m.end_date ? Math.ceil((Date.parse(m.end_date) - Date.parse(new Date().toISOString().slice(0, 10))) / 86400000) : null
  if (left != null && left <= 7) return { label: 'Sắp hết hạn', tone: 'warn' }
  return { label: 'Đang hoạt động', tone: 'ok' }
}

const vnHM = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' })
function beep(ok: boolean) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const tone = (freq: number, at: number) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = freq
      g.gain.value = 0.15
      o.connect(g)
      g.connect(ctx.destination)
      o.start(ctx.currentTime + at)
      o.stop(ctx.currentTime + at + 0.14)
    }
    if (ok) tone(880, 0)
    else { tone(330, 0); tone(330, 0.2) }
    setTimeout(() => ctx.close(), 800)
  } catch { /* trình duyệt chặn âm thanh: bỏ qua */ }
}

function notify(it: ScanItem, label: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  if (!document.hidden && document.hasFocus()) return
  try {
    const m = it.member
    const n = new Notification(m ? `${label}: ${m.name}` : 'Khách quét mặt chưa nhận ra', {
      body: m ? `${m.code} · ${m.package_name ?? 'Chưa có gói'}${m.debt > 0 ? ` · Nợ ${fmtMoney(m.debt)}` : ''}` : `Mã ${it.employee_no}`,
      tag: `scan-${it.id}`,
      requireInteraction: it.result !== 'allowed',
      icon: '/icon-192.png',
    })
    n.onclick = () => { window.focus(); n.close() }
  } catch { /* trình duyệt không cho tạo thông báo: bỏ qua */ }
}

declare global { interface Window { gymhubPopup?: { setVisible(v: boolean, h?: number): void; openPage?(path: string): void } } }

const properName = (n: string) => n.trim().split(/\s+/).map((w) => w.charAt(0).toLocaleUpperCase('vi-VN') + w.slice(1).toLocaleLowerCase('vi-VN')).join(' ')

export default function ScanPopup({ appMode = false }: { appMode?: boolean }) {
  const nav = useNavigate()
  const { can } = usePermission()
  const allowed = can('checkins.read')
  const since = useRef<string | null>(null)
  const lastOk = useRef<Map<string, number>>(new Map())
  const fresh = useCallback((items: ScanItem[]) => {
    if (!appMode) return items
    return items.filter((it) => {
      const key = `${it.member?.id ?? it.employee_no}:${it.result}`
      const now = Date.now()
      const prev = lastOk.current.get(key)
      lastOk.current.set(key, now)
      return !(prev && now - prev < 10000)
    })
  }, [appMode])
  const [queue, setQueue] = useState<ScanItem[]>([])
  const [bridgeOk, setBridgeOk] = useState<boolean | null>(null)
  const [paused, setPaused] = useState<boolean | null>(null)
  const cur = queue[0]

  useEffect(() => {
    if (!allowed) return
    let alive = true
    let ctl: AbortController | null = null
    const kick = () => ctl?.abort()
    window.addEventListener('online', kick)
    window.addEventListener('gh-resume', kick)
    document.addEventListener('visibilitychange', kick)
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const loop = async () => {
      while (alive) {
        ctl = new AbortController()
        try {
          const params: Record<string, string | number> = { wait: 20 }
          if (since.current) params.since = since.current
          const { data } = await api.get<{ data: { now: string; items: ScanItem[]; bridge_ok: boolean | null; paused?: boolean | null } }>('/attendance/scans', { params, timeout: 30000, signal: ctl.signal })
          if (!alive) return
          since.current = data.data.now
          setBridgeOk(data.data.bridge_ok)
          setPaused(data.data.paused ?? null)
          if (data.data.items.length) {
            if (!appMode) data.data.items.forEach((it) => notify(it, verdict(it).label))
            const items = fresh(data.data.items)
            if (items.length) setQueue((q) => [...q, ...items])
          }
        } catch (e) {
          if (!(e as { code?: string })?.code?.includes('CANCEL')) await sleep(2000)
        }
      }
    }
    loop()
    return () => {
      alive = false
      ctl?.abort()
      window.removeEventListener('online', kick)
      window.removeEventListener('gh-resume', kick)
      document.removeEventListener('visibilitychange', kick)
    }
  }, [allowed, appMode, fresh])

  useEffect(() => {
    const on = (e: Event) => {
      const items = fresh([(e as CustomEvent<ScanItem>).detail])
      if (items.length) setQueue((q) => [...q, ...items])
    }
    window.addEventListener('gh-scan-popup', on)
    return () => window.removeEventListener('gh-scan-popup', on)
  }, [fresh])

  const next = useCallback(() => { setQueue((q) => q.slice(1)) }, [])

  useEffect(() => {
    if (!cur) return
    if (!appMode) beep(cur.result === 'allowed')
    const t = setTimeout(next, appMode || cur.result === 'allowed' ? 10000 : 25000)
    return () => clearTimeout(t)
  }, [cur, next, appMode])

  useEffect(() => {
    if (appMode) window.gymhubPopup?.setVisible(!!cur)
  }, [appMode, cur])

  const warn = !appMode && bridgeOk === false && !paused ? <div className="scan-offline" role="alert">Cầu nối máy chấm công đang tắt. Khách quét mặt sẽ không hiện popup và không tự check-in. Hãy mở lại chay-quet.bat trên máy này.</div> : null
  if (!cur) return <>{warn}</>
  const m = cur.member
  const v = verdict(cur)
  const daysLeft = m?.end_date ? Math.ceil((new Date(m.end_date).getTime() - Date.now()) / 86400000) : null
  const needRenew = !!m && (cur.result !== 'allowed' || m.state === 'expired' || m.state === 'no_package' || (daysLeft !== null && daysLeft <= 7))
  const days = m?.end_date ? daysLeftText(m.end_date) : ''
  const at = new Date(cur.scanned_at)
  const hm = at.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const chip = m ? packageChip(m) : null
  const away = m?.last_checkin_at ? Math.max(1, Math.round((Date.now() - Date.parse(m.last_checkin_at)) / 86400000)) : null
  const go = (to: string) => {
    if (appMode) { window.gymhubPopup?.openPage?.(to); setQueue([]); return }
    next(); nav(to)
  }
  return (
    <>
    {warn}
    <div className={`scan-overlay${appMode ? ' scan-app' : ''}`} role="alertdialog" aria-live="assertive" aria-label="Khách vừa quét mặt">
      <div className={`scan-card scan-${v.tone}`}>
        <div className="scan-banner">
          <div className="scan-title">{v.label}</div>
          {m && <span className="scan-meta">{hm}{m.branch ? ` ${m.branch.name}` : ''}</span>}
          {appMode && <button type="button" className="scan-x" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => setQueue([])}>&minus;</button>}
          <button type="button" className="scan-x" aria-label="Đóng" onClick={next}>&times;</button>
        </div>
        {m ? (
          <>
            <div className="scan-person">
              <MemberAvatar member={{ id: m.id, name: m.name, has_photo: m.has_photo, photo_version: m.photo_version }} size={192} />
              <div>
                <div className="scan-name">{properName(m.name)}</div>
                <div className="scan-sub">{m.code} · {m.phone}</div>
              </div>
            </div>
            <dl className="scan-rows">
              <div className="scan-row">
                <dt>Giờ vào</dt>
                <dd>
                  <b>{hm}</b>
                  <span className={`scan-chip ${cur.result === 'allowed' ? 'ok' : v.tone}`}>{cur.result === 'allowed' ? 'Đúng giờ' : v.label}</span>
                  {(m.outside_count ?? 0) > 0 && <span className="scan-hint">Quá giờ {m.outside_count} lần{m.outside_at?.length ? ` (${m.outside_at.map(vnHM).join(', ')})` : ''}</span>}
                  {away != null && away > 14 && <span className="scan-chip warn">Lâu chưa đến</span>}
                  <div className="scan-hint">{m.last_checkin_at ? `Lần trước: ${fmtDate(m.last_checkin_at)} (${away} ngày trước)` : 'Chưa có lần check-in trước'}</div>
                </dd>
              </div>
              <div className="scan-row">
                <dt>Gói tập</dt>
                <dd>
                  <b>{m.package_name ?? 'Chưa có gói member'}</b>
                  {chip && <span className={`scan-chip ${chip.tone}`}>{chip.label}</span>}
                  {m.end_date && <div className="scan-hint">Đến {fmtDate(m.end_date)}{days ? `, ${days}` : ''}</div>}
                </dd>
              </div>
              {m.pt && (
                <div className="scan-row">
                  <dt>Gói PT</dt>
                  <dd>
                    <b>{m.pt.package_name}</b>
                    {m.pt.pt_name && <span className="scan-hint"> · PT {m.pt.pt_name}</span>}
                    {m.pt.sessions_left != null && m.pt.sessions_total ? (
                      <div className="scan-pt">
                        <div className="scan-bar"><span style={{ width: `${Math.max(0, Math.min(100, ((m.pt.sessions_total - m.pt.sessions_left) / m.pt.sessions_total) * 100))}%` }} /></div>
                        <span className={m.pt.sessions_left <= 3 ? 'scan-debt' : ''}>Còn {m.pt.sessions_left}/{m.pt.sessions_total} buổi{m.pt.sessions_left <= 3 ? ', sắp hết, nhắc gia hạn' : ''}</span>
                      </div>
                    ) : null}
                    {m.state === 'expired' && (m.pt.sessions_left ?? 0) > 0 && <div className="scan-debt" style={{ marginTop: 4 }}>Còn {m.pt.sessions_left} buổi PT, cần gia hạn member để tập tiếp</div>}
                  </dd>
                </div>
              )}
              {m.debt > 0 && (
              <div className="scan-row">
                <dt>Công nợ</dt>
                <dd>{m.debt > 0 ? <><span className="scan-debt">{fmtMoney(m.debt)}</span>{m.debt_contract ? ` (${m.debt_contract.code})` : ''}{m.debt_contract?.due_date ? ` hạn đóng ${fmtDate(m.debt_contract.due_date)}` : ''}{(m.debt_contract?.overdue_days ?? 0) > 0 && <> <Chip tone="bad">quá hạn {m.debt_contract!.overdue_days} ngày</Chip></>}</> : 'Không có'}</dd>
              </div>
              )}
            </dl>
            {(!appMode || m.debt_contract || needRenew) && <div className="scan-foot">
              {!appMode && <Button onClick={() => go(`/members?q=${encodeURIComponent(m.code)}`)}>Mở hồ sơ</Button>}
              {m.debt_contract && <Button variant="primary" onClick={() => go(`/contracts/${m.debt_contract!.id}`)}>Thu tiền</Button>}
              {needRenew && <Button variant={m.debt_contract ? 'secondary' : 'primary'} onClick={() => go(`/contracts/new?member_id=${m.id}`)}>Gia hạn</Button>}
            </div>}
          </>
        ) : (
          <>
            <div className="scan-plain">
              Máy chấm công báo mã <b>{cur.employee_no}</b>, chưa khớp hội viên nào.
              <div className="scan-hint">Nhập mã này vào ô Face ID của hội viên (Hồ sơ hội viên) để lần sau nhận ra.</div>
            </div>
            <div className="scan-foot"><Button onClick={next}>Đóng</Button></div>
          </>
        )}
        {queue.length > 1 && <div className="scan-more">Còn {queue.length - 1} lượt quét nữa</div>}
      </div>
    </div>
    </>
  )
}
