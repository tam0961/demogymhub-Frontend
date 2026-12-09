import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { daysLeft, daysLeftText, fmtDate as fmtDateFull, fmtMoney } from '../lib/format'
import { usePermission } from '../context/usePermission'
import { MemberAvatar } from './MemberAvatar'
import { Button, Chip } from './ui'

interface ScanMember {
  id: string; code: string; name: string; phone: string; joined_at?: string | null; has_photo: boolean; photo_version: number | null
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
  OVERDUE_DEBT: { label: 'Quá hạn thanh toán', tone: 'bad' },
}

type Tone = 'ok' | 'warn' | 'bad'

function verdict(it: ScanItem): { label: string; tone: Tone } {
  if (!it.member) return { label: 'Không nhận ra khách', tone: 'bad' }
  if ((it.member.debt_contract?.overdue_days ?? 0) > 0) return { label: 'Quá hạn thanh toán', tone: 'bad' }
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
  return { label: 'Còn hạn', tone: 'ok' }
}

const fmtDate = (d: string) => fmtDateFull(d).replace(/(\d{2})(\d{2})$/, '$2')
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

const CARD_W = 720
const CARD_H = 452
const SLIDE_GAP = 16
const SHADOW_PAD = 18
const SCALE = 1.1
const SLOT_W = Math.round(CARD_W * SCALE)
const SLOT_H = Math.round(CARD_H * SCALE)
const ROW_GAP = 8
function slideLayout() {
  const max = Math.max(1, Math.floor((window.screen.availWidth - 40 - 2 * SHADOW_PAD + SLIDE_GAP) / (SLOT_W + SLIDE_GAP)))
  const rows = Math.max(1, Math.floor((window.screen.availHeight - 2 * SHADOW_PAD + ROW_GAP) / (SLOT_H + ROW_GAP)))
  return { max, rows, cap: max * rows, width: max * SLOT_W + (max - 1) * SLIDE_GAP + 2 * SHADOW_PAD, heightFor: (r: number) => r * SLOT_H + (r - 1) * ROW_GAP + 2 * SHADOW_PAD }
}

declare global { interface Window { gymhubPopup?: { setVisible(v: boolean, h?: number, w?: number): void; openPage?(path: string): void } } }

const dueText = (d: string) => { const n = daysLeft(d); return n == null ? "" : n > 0 ? ` (còn ${n} ngày)` : n === 0 ? " (hôm nay)" : "" }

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
  }, [fresh, appMode])

  const next = useCallback(() => { setQueue((q) => q.slice(1)) }, [])

  useEffect(() => {
    if (!cur || appMode) return
    if (!appMode) beep(cur.result === 'allowed')
    const t = setTimeout(next, appMode || cur.result === 'allowed' ? 10000 : 25000)
    return () => clearTimeout(t)
  }, [cur, next, appMode])

  const shown = appMode ? queue : []
  const lay = slideLayout()
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const [leaving, setLeaving] = useState<Set<string>>(new Set())
  const [pushed, setPushed] = useState<Set<string>>(new Set())
  const [entered, setEntered] = useState<Set<string>>(new Set())
  const lastPos = useRef<Map<string, { x: number; y: number; s: number }>>(new Map())
  const active = shown.filter((x) => !leaving.has(x.id) && !pushed.has(x.id))
  const activeKey = active.map((x) => x.id).join('|')
  const dismiss = useCallback((id: string) => {
    setLeaving((l) => new Set(l).add(id))
    setTimeout(() => {
      setQueue((q) => q.filter((x) => x.id !== id))
      setLeaving((l) => { const n = new Set(l); n.delete(id); return n })
    }, 330)
  }, [])

  useEffect(() => {
    if (!appMode) return
    const ids = new Set(activeKey ? activeKey.split('|') : [])
    timers.current.forEach((t, id) => { if (!ids.has(id)) { clearTimeout(t); timers.current.delete(id) } })
    ids.forEach((id) => {
      if (!timers.current.has(id)) timers.current.set(id, setTimeout(() => { timers.current.delete(id); dismiss(id) }, 10000))
    })
  }, [appMode, activeKey, dismiss])

  useEffect(() => () => { timers.current.forEach((t) => clearTimeout(t)) }, [])

  useEffect(() => {
    if (!appMode) return
    const act = queue.filter((x) => !leaving.has(x.id) && !pushed.has(x.id))
    const extra = act.slice(0, Math.max(0, act.length - lay.cap))
    if (!extra.length) return
    const ids = new Set(extra.map((x) => x.id))
    setPushed((p) => { const n = new Set(p); ids.forEach((i) => n.add(i)); return n })
    setTimeout(() => {
      setQueue((q) => q.filter((x) => !ids.has(x.id)))
      setPushed((p) => { const n = new Set(p); ids.forEach((i) => n.delete(i)); return n })
    }, 650)
  }, [appMode, queue, leaving, pushed, lay.cap])

  useEffect(() => {
    if (!appMode) return
    const fresh = queue.filter((x) => !entered.has(x.id))
    if (!fresh.length) return
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setEntered((e) => { const n = new Set(e); fresh.forEach((x) => n.add(x.id)); return n })))
    return () => cancelAnimationFrame(raf)
  }, [appMode, queue, entered])

  const hasShown = shown.length > 0
  const winH = lay.heightFor(Math.min(lay.rows, Math.max(1, Math.ceil(shown.filter((x) => !pushed.has(x.id)).length / lay.max))))
  useEffect(() => {
    if (!appMode) return
    if (!hasShown) { window.gymhubPopup?.setVisible(false); return }
    window.gymhubPopup?.setVisible(true, winH, lay.width)
  }, [appMode, hasShown, winH, lay.width])

  const warn = !appMode && bridgeOk === false && !paused ? <div className="scan-offline" role="alert">Cầu nối máy chấm công đang tắt. Khách quét mặt sẽ không hiện popup và không tự check-in. Hãy mở lại chay-quet.bat trên máy này.</div> : null
  if (!cur) return <>{warn}</>
  const go = (to: string) => {
    if (appMode) { window.gymhubPopup?.openPage?.(to); setQueue([]); return }
    next(); nav(to)
  }
  const renderCard = (it: ScanItem, close: () => void) => {
    const m = it.member
    const v = verdict(it)
    const daysLeft = m?.end_date ? Math.ceil((new Date(m.end_date).getTime() - Date.now()) / 86400000) : null
    const needRenew = !!m && (it.result !== 'allowed' || m.state === 'expired' || m.state === 'no_package' || (daysLeft !== null && daysLeft <= 7))
    const days = m?.end_date ? daysLeftText(m.end_date) : ''
    const at = new Date(it.scanned_at)
    const hm = at.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
    const chip = m ? packageChip(m) : null
    const away = m?.last_checkin_at ? Math.max(1, Math.round((Date.now() - Date.parse(m.last_checkin_at)) / 86400000)) : null
    const lastTxt = m ? (m.last_checkin_at ? `Lần trước: ${fmtDate(m.last_checkin_at)} (${away} ngày trước)${appMode && (m.outside_count ?? 0) > 0 ? ` · quá giờ ${m.outside_count} lần` : ''}` : 'Chưa có lần check-in trước') : ''
    return (
          <div className={`scan-card scan-${v.tone}`}>
        {appMode && <div className="scan-timer" />}
            <div className="scan-banner">
              <div className="scan-title">{v.label}</div>
              {m && <span className="scan-meta">{hm}{m.branch ? ` ${m.branch.name}` : ''}</span>}
              {appMode && <button type="button" className="scan-x" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => setQueue([])}>&minus;</button>}
              <button type="button" className="scan-x" aria-label="Đóng" onClick={close}>&times;</button>
            </div>
            {m ? (
              <>
                <div className="scan-person">
                  <MemberAvatar member={{ id: m.id, name: m.name, has_photo: m.has_photo, photo_version: m.photo_version }} size={136} />
                  <div>
                    <div className="scan-name">{properName(m.name)}</div>
                    <div className="scan-sub">{m.code} · {m.phone}</div>
                    {m.joined_at && <div className="scan-hint">Đăng ký lần đầu: {fmtDate(m.joined_at)}</div>}
                  </div>
                </div>
                <dl className="scan-rows">
                  <div className="scan-row">
                    <dt>Giờ vào{appMode && <div className="scan-dt-hint">{lastTxt}</div>}</dt>
                    <dd>
                      {appMode && m.debt > 0 ? (
                        <div className="scan-pkgs">
                          <div>
                          <b>{hm}</b>
                          <span className={`scan-chip ${it.result === 'allowed' ? 'ok' : v.tone}`}>{it.result === 'allowed' ? 'Đúng giờ' : (REASON[it.reason ?? '']?.label ?? v.label)}</span>
                          {!appMode && (m.outside_count ?? 0) > 0 && <span className="scan-hint">Quá giờ {m.outside_count} lần{m.outside_at?.length ? ` (${m.outside_at.map(vnHM).join(', ')})` : ''}</span>}
                          {away != null && away > 14 && <span className="scan-chip warn">Lâu chưa đến</span>}
                          {!appMode && <div className="scan-hint">{lastTxt}</div>}
                          </div>
                          <div>
                          <b>Nợ</b> <span className="scan-debt">{fmtMoney(m.debt)}</span>
                          {m.debt_contract?.due_date && <div className="scan-hint">Hạn {fmtDate(m.debt_contract.due_date)}{dueText(m.debt_contract.due_date)}{(m.debt_contract.overdue_days ?? 0) > 0 && <span className="scan-debt"> · quá {m.debt_contract.overdue_days} ngày</span>}</div>}
                          </div>
                        </div>
                      ) : (
                        <>
                      <b>{hm}</b>
                      <span className={`scan-chip ${it.result === 'allowed' ? 'ok' : v.tone}`}>{it.result === 'allowed' ? 'Đúng giờ' : v.label}</span>
                      {(m.outside_count ?? 0) > 0 && <span className="scan-hint">Quá giờ {m.outside_count} lần{m.outside_at?.length ? ` (${m.outside_at.map(vnHM).join(', ')})` : ''}</span>}
                      {away != null && away > 14 && <span className="scan-chip warn">Lâu chưa đến</span>}
                      {!appMode && <div className="scan-hint">{lastTxt}</div>}
                        </>
                      )}
                    </dd>
                  </div>
                  <div className="scan-row">
                    <dt>Gói tập</dt>
                    <dd>
                      {appMode && m.pt ? (
                        <div className="scan-pkgs plus">
                          <div>
                          <div className="scan-l1"><b>{m.pt.package_name}</b></div>
                          {m.pt.sessions_left != null && m.pt.sessions_total ? <div className={m.pt.sessions_left <= 3 || (m.state === 'expired' && m.pt.sessions_left > 0) ? 'scan-debt' : 'scan-hint'}>Còn {m.pt.sessions_left}/{m.pt.sessions_total}{m.state === 'expired' && m.pt.sessions_left > 0 ? ' · cần gia hạn' : m.pt.pt_name ? ` · ${m.pt.pt_name}` : ''}</div> : m.pt.pt_name ? <div className="scan-hint">{m.pt.pt_name}</div> : null}
                          </div>
                          <div>
                          <div className="scan-l1"><b>{m.package_name ?? 'Chưa có gói member'}</b>{chip && <span className={`scan-chip ${chip.tone}`}>{chip.label}</span>}</div>
                          {m.end_date && <div className="scan-hint">Đến {fmtDate(m.end_date)}{days ? `, ${days}` : ''}</div>}
                          </div>
                        </div>
                      ) : (
                        <>
                      <div className="scan-l1"><b>{m.package_name ?? 'Chưa có gói member'}</b>{chip && <span className={`scan-chip ${chip.tone}`}>{chip.label}</span>}</div>
                      {m.end_date && <div className="scan-hint">Đến {fmtDate(m.end_date)}{days ? `, ${days}` : ''}</div>}
                        </>
                      )}
                    </dd>
                  </div>
                  {!appMode && m.pt && (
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
                  {!appMode && m.debt > 0 && (
                  <div className="scan-row">
                    <dt>Công nợ</dt>
                    <dd>{m.debt > 0 ? <><span className="scan-debt">{fmtMoney(m.debt)}</span>{m.debt_contract?.due_date && <div className="scan-hint">Hạn đóng {fmtDate(m.debt_contract.due_date)}{dueText(m.debt_contract.due_date)}</div>}{(m.debt_contract?.overdue_days ?? 0) > 0 && <> <Chip tone="bad">quá hạn {m.debt_contract!.overdue_days} ngày</Chip></>}</> : 'Không có'}</dd>
                  </div>
                  )}
                </dl>
                {<div className="scan-foot">
                  {!appMode && <Button onClick={() => go(`/members?q=${encodeURIComponent(m.code)}`)}>Mở hồ sơ</Button>}
                  {m.debt_contract && <Button variant="primary" onClick={() => go(`/contracts/${m.debt_contract!.id}`)}>Thu tiền</Button>}
                  {needRenew && <Button variant={m.debt_contract ? 'secondary' : 'primary'} onClick={() => go(`/contracts/new?member_id=${m.id}`)}>Gia hạn</Button>}
                </div>}
              </>
            ) : (
              <>
                <div className="scan-plain">
                  Máy chấm công báo mã <b>{it.employee_no}</b>, chưa khớp hội viên nào.
                  <div className="scan-hint">Nhập mã này vào ô Face ID của hội viên (Hồ sơ hội viên) để lần sau nhận ra.</div>
                </div>
                <div className="scan-foot"><Button onClick={close}>Đóng</Button></div>
              </>
            )}
            {!appMode && queue.length > 1 && <div className="scan-more">Còn {queue.length - 1} lượt quét nữa</div>}
          </div>
    )
  }
  if (appMode) {
    const n = active.length
    const posFor = (i: number) => {
      const row = Math.floor(i / lay.max)
      const inRow = Math.min(lay.max, n - row * lay.max)
      const col = lay.max - inRow + (i - row * lay.max)
      return { x: SHADOW_PAD + col * (SLOT_W + SLIDE_GAP), y: SHADOW_PAD + row * (SLOT_H + ROW_GAP), s: SCALE }
    }
    return (
      <div className="scan-overlay scan-app" role="alertdialog" aria-live="assertive" aria-label="Khách vừa quét mặt">
        <div className="scan-grid" style={{ width: lay.width, height: winH }}>
          {shown.map((it) => {
            const ai = active.findIndex((a) => a.id === it.id)
            const p = ai >= 0 ? posFor(ai) : lastPos.current.get(it.id) ?? posFor(0)
            if (ai >= 0) lastPos.current.set(it.id, p)
            let tx = p.x
            let op = 1
            if (!entered.has(it.id)) { tx = p.x + 90; op = 0 }
            if (pushed.has(it.id)) { tx = -(CARD_W * p.s) - 40; op = 0 }
            return (
              <div key={it.id} className="scan-slot" style={{ transform: `translate(${tx}px, ${p.y}px) scale(${p.s})`, opacity: op }}>
                <div className={`scan-slot-in${leaving.has(it.id) ? ' leaving' : ''}`}>{renderCard(it, () => dismiss(it.id))}</div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }
  return (
    <>
    {warn}
    <div className="scan-overlay" role="alertdialog" aria-live="assertive" aria-label="Khách vừa quét mặt">
      {renderCard(cur, next)}
    </div>
    </>
  )
}
