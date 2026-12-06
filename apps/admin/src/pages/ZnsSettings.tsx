import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDateTime } from '../lib/format'
import ZaloBotPanel from './ZaloBotPanel'
import { ConfirmDialog } from '../components/Dialogs'
import { Icon } from '../components/icons'
import { DataTable, type Column } from '../components/DataTable'
import { Button, Chip, Field, Input, PageHeader, Panel, Select, useToast } from '../components/ui'

type EventKey = 'new_contract' | 'payment_due' | 'expiring' | 'pt_signed'

interface EventDef { key: EventKey; label: string; hint: string; vars: string[]; hasDays?: boolean }
const EVENTS: EventDef[] = [
  { key: 'new_contract', label: 'Đăng ký gói mới', hint: 'Gửi ngay khi hợp đồng mới được kích hoạt.', vars: ['customer_name', 'customer_tel', 'member_code', 'contract_code', 'package_name', 'start_date', 'end_date', 'total_amount', 'paid_amount', 'gym_name'] },
  { key: 'payment_due', label: 'Nhắc thanh toán', hint: 'Gửi từ 9h cho hợp đồng còn nợ có ngày hẹn thanh toán. Số ngày là số ngày trước hạn, 0 là đúng ngày hẹn, mỗi mốc gửi một lần. Bỏ qua khách đã thanh toán đủ.', vars: ['customer_name', 'customer_tel', 'member_code', 'contract_code', 'package_name', 'amount_due', 'due_date', 'days_left', 'gym_name'], hasDays: true },
  { key: 'expiring', label: 'Nhắc hết hạn', hint: 'Gửi mỗi ngày từ 10h cho hợp đồng sắp hết hạn, mỗi mốc gửi một lần. Bỏ qua khách đã gia hạn.', vars: ['customer_name', 'customer_tel', 'member_code', 'contract_code', 'package_name', 'end_date', 'days_left', 'gym_name'], hasDays: true },
  { key: 'pt_signed', label: 'Khách ký xác nhận buổi PT', hint: 'Gửi ngay sau khi khách ký xác nhận buổi tập 1:1, kèm số buổi còn lại.', vars: ['customer_name', 'customer_tel', 'member_code', 'package_name', 'pt_name', 'session_no', 'session_time', 'sessions_left', 'gym_name'] },
]
const EVENT_LABEL: Record<string, string> = Object.fromEntries(EVENTS.map((e) => [e.key, e.label]))

interface EventForm { enabled: boolean; templateId: string; days: string; params: [string, string][] }
type TopKey = 'appId' | 'oaId' | 'testPhone' | 'secretKey' | 'accessToken' | 'refreshToken'
type Form = Record<TopKey, string> & { events: Record<EventKey, EventForm> }
interface ServerCfg {
  app_id: string; oa_id: string; test_phone: string; has_secret_key: boolean; has_access_token: boolean; has_refresh_token: boolean
  linked: boolean; auth_error: string; redirect_uri: string
  events: Record<EventKey, { enabled: boolean; template_id: string; days: number[]; params: Record<string, string> }>
}
const LOG_COLUMNS: Column<LogRow>[] = [
  { key: 'time', header: 'Thời gian', render: (l) => fmtDateTime(l.created_at) },
  { key: 'member', header: 'Hội viên', render: (l) => l.member_name || '-' },
  { key: 'event', header: 'Sự kiện', render: (l) => EVENT_LABEL[l.event] ?? l.event },
  { key: 'phone', header: 'Số điện thoại', render: (l) => l.phone },
  { key: 'status', header: 'Kết quả', render: (l) => (<><Chip tone={l.status === 'sent' ? 'ok' : l.status === 'failed' ? 'bad' : 'warn'}>{l.status === 'sent' ? 'Đã gửi' : l.status === 'failed' ? 'Lỗi' : 'Đang gửi'}</Chip>{l.error && <div className="cell-sub">{l.error}</div>}</>) },
]

interface LogRow { id: string; event: string; member_name: string; phone: string; status: string; error: string | null; created_at: string }

const VAR_LABEL: Record<string, string> = {
  customer_name: 'Tên khách', customer_tel: 'Số điện thoại khách', member_code: 'Mã hội viên', session_no: 'Buổi thứ', start_date: 'Ngày bắt đầu', total_amount: 'Tổng tiền hợp đồng', paid_amount: 'Đã thanh toán', contract_code: 'Mã hợp đồng', package_name: 'Tên gói', end_date: 'Ngày hết hạn', days_left: 'Số ngày còn lại',
  amount_due: 'Số tiền còn nợ', due_date: 'Hạn thanh toán', pt_name: 'Tên PT', session_time: 'Giờ buổi tập', sessions_left: 'Số buổi còn lại', gym_name: 'Tên phòng gym',
}
const GUESS: [RegExp, string][] = [
  [/tel|phone|sdt|dien_?thoai/i, 'customer_tel'], [/member|customer_?code|ma_?(kh|hv)\b/i, 'member_code'], [/session_?no|buoi_?thu|nth/i, 'session_no'], [/paid|payment|da_?thanh_?toan/i, 'paid_amount'], [/total|tong_?tien|order/i, 'total_amount'], [/start|begin|bat_?dau/i, 'start_date'], [/due|han_?thanh|deadline/i, 'due_date'], [/amount|money|price|debt|tien|cost/i, 'amount_due'], [/end|expire|het_?han/i, 'end_date'],
  [/days?_?left|so_?ngay/i, 'days_left'], [/sessions?|buoi/i, 'sessions_left'], [/time|gio/i, 'session_time'], [/pt|trainer|coach/i, 'pt_name'],
  [/package|goi|service/i, 'package_name'], [/contract|code|ma_?hd/i, 'contract_code'], [/gym|brand|shop/i, 'gym_name'], [/name|ten|customer|khach/i, 'customer_name'],
]
const guessVar = (param: string, vars: string[]) => {
  if (vars.includes(param)) return param
  const g = GUESS.find(([re, v]) => re.test(param) && vars.includes(v))
  return g ? g[1] : ''
}
interface Tpl { id: string; name: string; status: string }
interface TplParam { name: string; required: boolean }
const fromServer = (c: ServerCfg): Form => ({
  appId: c.app_id, oaId: c.oa_id, testPhone: c.test_phone, secretKey: '', accessToken: '', refreshToken: '',
  events: Object.fromEntries(EVENTS.map((e) => {
    const s = c.events[e.key]
    return [e.key, { enabled: s.enabled, templateId: s.template_id, days: s.days.join(', '), params: Object.entries(s.params) }]
  })) as Record<EventKey, EventForm>,
})
const parseDays = (t: string) => t.split(/[,\s]+/).filter(Boolean).map(Number)

export default function ZnsSettings({ embedded = false }: { embedded?: boolean }) {
  const toast = useToast()
  const [form, setForm] = useState<Form | null>(null)
  const [has, setHas] = useState({ secret: false, access: false, refresh: false })
  const [logs, setLogs] = useState<LogRow[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [meta, setMeta] = useState({ linked: false, authError: '', redirectUri: '' })
  const [unlinking, setUnlinking] = useState(false)
  const [tpls, setTpls] = useState<Tpl[] | null>(null)
  const [syncing, setSyncing] = useState(false)

  const load = useCallback(async () => {
    try {
      const [c, l] = await Promise.all([api.get<{ data: ServerCfg }>('/zalo/config'), api.get<{ data: LogRow[] }>('/zalo/logs')])
      setForm(fromServer(c.data.data))
      setMeta({ linked: c.data.data.linked, authError: c.data.data.auth_error, redirectUri: c.data.data.redirect_uri })
      setHas({ secret: c.data.data.has_secret_key, access: c.data.data.has_access_token, refresh: c.data.data.has_refresh_token })
      setLogs(l.data.data)
    } catch (e) {
      setErr(apiError(e).message)
    }
  }, [])
  useEffect(() => { load() }, [load])
  const syncTemplates = useCallback(async (quiet = false) => {
    setSyncing(true)
    try {
      const { data } = await api.get<{ data: Tpl[] }>('/zalo/templates')
      setTpls(data.data)
      if (!quiet) toast(`Đã đồng bộ ${data.data.length} mẫu tin từ Zalo`)
    } catch (e) {
      if (!quiet) toast(apiError(e).message)
    } finally {
      setSyncing(false)
    }
  }, [toast])
  useEffect(() => { if (meta.linked) syncTemplates(true) }, [meta.linked, syncTemplates])
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const r = q.get('zalo')
    if (!r) return
    if (r === 'ok') toast('Đã liên kết Zalo OA')
    else setErr(q.get('msg') || 'Liên kết Zalo thất bại')
    window.history.replaceState(null, '', window.location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!form) return <><PageHeader title="Zalo" />{err ? <div className="form-error" role="alert">{err}</div> : <p className="cell-sub">Đang tải...</p>}</>

  const setTop = (k: TopKey, v: string) => setForm((f) => (f ? { ...f, [k]: v } : f))
  const setEv = (k: EventKey, patch: Partial<EventForm>) => setForm((f) => (f ? { ...f, events: { ...f.events, [k]: { ...f.events[k], ...patch } } } : f))

  const payload = () => ({
    app_id: form.appId.trim(), oa_id: form.oaId.trim(), test_phone: form.testPhone.trim(),
    secret_key: form.secretKey || undefined, access_token: form.accessToken || undefined, refresh_token: form.refreshToken || undefined,
    events: Object.fromEntries(EVENTS.map((e) => {
      const f = form.events[e.key]
      return [e.key, { enabled: f.enabled, template_id: f.templateId.trim(), days: e.hasDays ? parseDays(f.days) : [], params: Object.fromEntries(f.params.filter(([k, v]) => k.trim() && v)) }]
    })),
  })

  const badMin = (k: EventKey) => (k === 'payment_due' ? 0 : 1)
  const validate = () => {
    const badDays = EVENTS.find((d) => d.hasDays && form.events[d.key].enabled && !parseDays(form.events[d.key].days).every((n) => Number.isInteger(n) && n >= (badMin(d.key)) && n <= 90))
    if (badDays) return `"${badDays.label}": các mốc ngày phải từ ${badMin(badDays.key)} đến 90, cách nhau bằng dấu phẩy`
    const noTpl = EVENTS.find((d) => form.events[d.key].enabled && !form.events[d.key].templateId.trim())
    if (noTpl) return `"${noTpl.label}": cần nhập mã mẫu tin`
    return ''
  }

  const save = async (key = "oa") => {
    const bad = validate()
    setErr(bad)
    if (bad) return
    setSavingKey(key)
    try {
      await api.put('/zalo/config', payload())
      toast('Đã lưu cấu hình Zalo ZNS')
      await load()
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setSavingKey(null)
    }
  }

  const test = async (key: EventKey) => {
    const bad = validate()
    setErr(bad)
    if (bad) return
    try {
      await api.put('/zalo/config', payload())
      const { data } = await api.post<{ data: { status: string; error?: string } }>('/zalo/test', { event: key })
      toast(data.data.status === 'sent' ? 'Đã gửi tin thử' : `Không gửi được: ${data.data.error ?? data.data.status}`)
      await load()
    } catch (e) {
      toast(apiError(e).message)
    }
  }

  const link = async () => {
    setErr('')
    if (!form.appId.trim() || (!form.secretKey && !has.secret)) return setErr('Nhập App ID và Secret key trước khi liên kết')
    setBusy(true)
    try {
      await api.put('/zalo/config', payload())
      const { data } = await api.post<{ data: { url: string } }>('/zalo/oauth/start')
      window.location.href = data.data.url
    } catch (e) {
      setErr(apiError(e).message)
      setBusy(false)
    }
  }

  const unlink = async () => {
    setBusy(true)
    try {
      await api.post('/zalo/oauth/unlink')
      setUnlinking(false)
      toast('Đã hủy liên kết Zalo')
      await load()
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const previewTemplate = async (id: string) => {
    try {
      const { data } = await api.get<{ data: { url: string | null } }>(`/zalo/templates/${encodeURIComponent(id)}/preview`)
      if (data.data.url) window.open(data.data.url, '_blank', 'noopener')
      else toast('Zalo không trả về bản xem trước cho mẫu này')
    } catch (e) {
      toast(apiError(e).message)
    }
  }

  const pickTemplate = async (d: EventDef, id: string) => {
    setEv(d.key, { templateId: id })
    if (!id) return
    try {
      const { data } = await api.get<{ data: TplParam[] }>(`/zalo/templates/${encodeURIComponent(id)}`)
      const old = new Map(form.events[d.key].params)
      setEv(d.key, { templateId: id, params: data.data.map((p) => [p.name, old.get(p.name) || guessVar(p.name, d.vars)] as [string, string]) })
    } catch (e) {
      toast(apiError(e).message)
    }
  }
  const setParam = (k: EventKey, i: number, col: 0 | 1, v: string) => setEv(k, { params: form.events[k].params.map((p, j) => (j === i ? (col === 0 ? [v, p[1]] : [p[0], v]) : p) as [string, string]) })

  const toggleEvent = async (k: EventKey, enabled: boolean) => {
    const tpl = form.events[k].templateId.trim()
    if (enabled && !tpl) { toast('Nhập mã mẫu tin trước khi bật'); return }
    setEv(k, { enabled })
    try {
      const p = payload()
      await api.put('/zalo/config', { ...p, events: { ...p.events, [k]: { ...p.events[k], enabled } } })
      toast(enabled ? 'Đã bật' : 'Đã tắt')
    } catch (e) {
      setEv(k, { enabled: !enabled })
      toast(apiError(e).message)
    }
  }

  return (
    <>
      {!embedded && <PageHeader title="Zalo" />}
      {err && <div className="form-error" role="alert">{err}</div>}
      <ZaloBotPanel oa={
        <Panel title="Zalo OA" count={meta.linked ? <Chip tone="ok">Đã liên kết{form.oaId ? ` OA ${form.oaId}` : ''}</Chip> : <Chip tone="warn">Chưa liên kết</Chip>}>
          {meta.authError && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{meta.authError}</div>}
          <div className="form-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr)', gap: 6, marginTop: -10 }}>
            <Field label="App ID" htmlFor="z-app"><Input id="z-app" value={form.appId} onChange={(e) => setTop('appId', e.target.value)} /></Field>
            <Field label="Secret key" htmlFor="z-secret" hint={has.secret ? 'Đã lưu, để trống để giữ nguyên.' : undefined}>
              <Input id="z-secret" type="password" autoComplete="off" value={form.secretKey} onChange={(e) => setTop('secretKey', e.target.value)} />
            </Field>
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end', gap: 8 }}>
              {meta.linked && <Button variant="danger" disabled={busy} onClick={() => setUnlinking(true)}>Hủy liên kết</Button>}
              <Button disabled={savingKey === "oa"} onClick={() => save("oa")}>Lưu</Button>
              <Button variant="primary" disabled={busy} onClick={link}>{busy ? 'Đang xử lý...' : meta.linked ? 'Liên kết lại Zalo' : 'Liên kết Zalo'}</Button>
            </div>
          </div>
          {unlinking && <ConfirmDialog title="Hủy liên kết Zalo" danger confirmLabel="Hủy liên kết" busy={busy} onClose={() => setUnlinking(false)} message={<p style={{ margin: 0 }}>Xóa OA và token đang lưu. Tin ZNS sẽ ngừng gửi cho đến khi liên kết lại.</p>} onConfirm={unlink} />}
        </Panel>
      } zns={
      <Panel title="Tin nhắn ZNS">
        <div className="zns-grid">
          {EVENTS.map((d) => {
            const ev = form.events[d.key]
            return (
              <div key={d.key} className="zns-card">
                <label className="zns-head">
                  <input type="checkbox" role="switch" className="ios-switch" checked={ev.enabled} onChange={(e) => toggleEvent(d.key, e.target.checked)} />
                  <span className="cell-main">{d.label}</span>
                </label>
                <div className="cell-sub">{d.hint}</div>
                <div className="zns-row" style={d.hasDays ? { gridTemplateColumns: "minmax(0, 1fr) 110px" } : undefined}>
                  <Field label="Mẫu tin" htmlFor={`z-tpl-${d.key}`}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {tpls ? (
                        <Select id={`z-tpl-${d.key}`} value={ev.templateId} onChange={(e) => pickTemplate(d, e.target.value)}>
                          <option value="">Chọn mẫu tin</option>
                          {ev.templateId && !tpls.some((t) => t.id === ev.templateId) && <option value={ev.templateId}>Mã {ev.templateId}</option>}
                          {tpls.map((t) => <option key={t.id} value={t.id} disabled={t.status !== 'ENABLE'}>{t.name} ({t.id}){t.status !== 'ENABLE' ? ` - ${t.status}` : ''}</option>)}
                        </Select>
                      ) : (
                        <Input id={`z-tpl-${d.key}`} placeholder="Mã mẫu tin" value={ev.templateId} onChange={(e) => setEv(d.key, { templateId: e.target.value })} />
                      )}
                      <Button small type="button" disabled={syncing || !meta.linked} title={meta.linked ? undefined : 'Liên kết Zalo trước'} onClick={() => syncTemplates()}>{syncing ? '...' : 'Đồng bộ'}</Button>
                    </div>
                  </Field>
                  {d.hasDays && (
                    <Field label="Gửi trước (ngày)" htmlFor={`z-days-${d.key}`}>
                      <Input id={`z-days-${d.key}`} placeholder={d.key === 'payment_due' ? '3, 0' : '30, 14, 7'} value={ev.days} onChange={(e) => setEv(d.key, { days: e.target.value })} />
                    </Field>
                  )}
                </div>
                <div className="field">
                  <label>Tham số mẫu</label>
                  {ev.params.length === 0 && <div className="cell-sub">{ev.templateId ? 'Mẫu này không có tham số.' : 'Chọn mẫu tin để tự lấy tham số.'}</div>}
                  {ev.params.map(([k, v], i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                      <Input aria-label="Tham số của mẫu" placeholder="tên tham số" value={k} onChange={(e) => setParam(d.key, i, 0, e.target.value)} />
                      <b>=</b>
                      <Select aria-label="Dữ liệu" value={v} onChange={(e) => setParam(d.key, i, 1, e.target.value)}>
                        <option value="">Chọn dữ liệu</option>
                        {d.vars.map((x) => <option key={x} value={x}>{VAR_LABEL[x] ?? x}</option>)}
                      </Select>
                      <Button small type="button" aria-label="Xóa tham số" onClick={() => setEv(d.key, { params: ev.params.filter((_, j) => j !== i) })}>×</Button>
                    </div>
                  ))}
                  <Button small type="button" onClick={() => setEv(d.key, { params: [...ev.params, ['', '']] })}>Thêm tham số</Button>
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 'auto', justifyContent: 'flex-end' }}>
                  <Button small type="button" aria-label="Xem trước mẫu tin" title="Xem trước mẫu tin" disabled={!ev.templateId.trim() || !meta.linked} onClick={() => previewTemplate(ev.templateId.trim())}><Icon name="eye" size={16} /></Button>
                  <Button small type="button" aria-label="Gửi thử" title="Gửi thử" onClick={() => test(d.key)}><Icon name="send" size={16} /></Button>
                  <Button small type="button" variant="primary" disabled={savingKey === d.key} onClick={() => save(d.key)}>Lưu</Button>
                </div>
              </div>
            )
          })}
        </div>
      </Panel>
      } />

      <Panel title="Lịch sử gửi gần đây" count={`${logs.length} tin`}>
        <div className="zns-log">
          <DataTable<LogRow>
            columns={LOG_COLUMNS}
            rows={logs}
            rowKey={(l) => l.id}
            pageSize={5}
            pageSizes={[5, 10, 25, 50]}
            itemLabel="tin"
            emptyText="Chưa gửi tin nào."
          />
        </div>
      </Panel>
    </>
  )
}
