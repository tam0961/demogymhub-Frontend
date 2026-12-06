import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { usePermission } from '../context/usePermission'
import { fillMail, isTicketMail, MAIL_SAMPLE, MAIL_VARS, type EventMailCfg, type MailEventKey } from '../lib/mailEvents'
import { Button, Field, Input, PageHeader, Panel, Segmented, Textarea, useToast } from '../components/ui'

interface ZnsEv { enabled: boolean; template_id: string; days: number[]; params: Record<string, string> }
interface ZnsCfg { app_id: string; oa_id: string; test_phone: string; events: Record<string, ZnsEv> }

const EVENTS: { key: string; mail?: MailEventKey; label: string; hint: string; zalo: boolean }[] = [
  { key: 'new_contract', mail: 'new_contract', label: 'Hợp đồng hội viên', hint: 'Ngay khi hợp đồng được kích hoạt (Zalo: đăng ký gói mới)', zalo: true },
  { key: 'ticket_freeze', mail: 'ticket_freeze', label: 'Phiếu bảo lưu', hint: 'Ngay sau khi khách ký phiếu trên iPad', zalo: false },
  { key: 'ticket_transfer', mail: 'ticket_transfer', label: 'Phiếu chuyển nhượng', hint: 'Ngay sau khi khách ký phiếu trên iPad', zalo: false },
  { key: 'ticket_upgrade', mail: 'ticket_upgrade', label: 'Phiếu nâng cấp', hint: 'Ngay sau khi khách ký phiếu trên iPad', zalo: false },
  { key: 'payment_due', label: 'Nhắc thanh toán', hint: 'Chỉ gửi Zalo, từ 9h theo mốc ngày đặt ở tab Zalo', zalo: true },
  { key: 'expiring', label: 'Nhắc hết hạn', hint: 'Chỉ gửi Zalo, từ 10h theo mốc ngày đặt ở tab Zalo', zalo: true },
]

export default function EventSettings() {
  const toast = useToast()
  const { can } = usePermission()
  const canEdit = can('system.manage_settings')
  const [mail, setMail] = useState<Record<MailEventKey, EventMailCfg> | null>(null)
  const [zns, setZns] = useState<ZnsCfg | null>(null)
  const [sel, setSel] = useState<MailEventKey>('new_contract')
  const [draft, setDraft] = useState<EventMailCfg | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.get<{ data: Record<MailEventKey, EventMailCfg> }>('/settings/event-mail').then((r) => setMail(r.data.data)).catch(() => setErr('Không tải được cấu hình mail'))
    api.get<{ data: ZnsCfg }>('/zalo/config').then((r) => setZns(r.data.data)).catch(() => setZns(null))
  }, [])
  useEffect(() => { if (mail) setDraft({ ...mail[sel] }) }, [sel, mail === null])

  const putMail = async (key: MailEventKey, cfg: EventMailCfg) => {
    const r = await api.put<{ data: EventMailCfg }>(`/settings/event-mail/${key}`, cfg)
    setMail((m) => (m ? { ...m, [key]: r.data.data } : m))
    return r.data.data
  }
  const toggleMail = async (key: MailEventKey, enabled: boolean) => {
    if (!mail) return
    try {
      await putMail(key, { ...mail[key], enabled })
      toast(enabled ? 'Đã bật gửi mail' : 'Đã tắt gửi mail')
    } catch (e) {
      toast(apiError(e).message, true)
    }
  }
  const toggleZalo = async (key: string, enabled: boolean) => {
    const cur = zns?.events[key]
    if (!zns || !cur) return
    if (enabled && !cur.template_id) { toast('Chọn mẫu tin ở tab Zalo trước khi bật', true); return }
    try {
      const { data } = await api.put<{ data: ZnsCfg }>('/zalo/config', { app_id: zns.app_id, oa_id: zns.oa_id, test_phone: zns.test_phone, events: { [key]: { ...cur, enabled } } })
      setZns(data.data)
      toast(enabled ? 'Đã bật gửi Zalo' : 'Đã tắt gửi Zalo')
    } catch (e) {
      toast(apiError(e).message, true)
    }
  }
  const saveDraft = async () => {
    if (!mail || !draft) return
    setBusy(true)
    setErr('')
    try {
      await putMail(sel, { ...draft, enabled: mail[sel].enabled })
      toast('Đã lưu mẫu mail')
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }
  const set = (p: Partial<EventMailCfg>) => setDraft((d) => (d ? { ...d, ...p } : d))
  const label = EVENTS.find((e) => e.key === sel)?.label ?? ''

  return (
    <>
      <PageHeader title="Sự kiện" sub="Khi có sự kiện xảy ra thì hệ thống tự gửi Zalo và mail cho khách. Mẫu tin Zalo chỉnh ở tab Zalo." />
      {err && <div className="form-error" role="alert">{err}</div>}
      <div style={{ width: 'fit-content', maxWidth: '100%' }}>
      <Panel title="Sự kiện gửi khách" flush>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th style={{ minWidth: 340 }}>Sự kiện</th><th style={{ width: 72, textAlign: 'center' }}>Zalo</th><th style={{ width: 72, textAlign: 'center' }}>Mail</th></tr></thead>
            <tbody>
              {EVENTS.map((d) => (
                <tr key={d.key}>
                  <td><span className="cell-main">{d.label}</span><div className="cell-sub">{d.hint}</div></td>
                  <td style={{ textAlign: 'center' }}>
                    {d.zalo
                      ? <input type="checkbox" role="switch" className="ios-switch" aria-label={`Gửi Zalo: ${d.label}`} disabled={!canEdit || !zns} checked={!!zns?.events[d.key]?.enabled} onChange={(e) => toggleZalo(d.key, e.target.checked)} />
                      : <span className="hint-muted">-</span>}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {d.mail ? <input type="checkbox" role="switch" className="ios-switch" aria-label={`Gửi mail: ${d.label}`} disabled={!canEdit || !mail} checked={!!mail?.[d.mail].enabled} onChange={(e) => toggleMail(d.mail as MailEventKey, e.target.checked)} /> : <span className="hint-muted">-</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      </div>
      <div style={{ height: 16 }} />
      <Panel title="Mẫu mail">
        <Segmented ariaLabel="Chọn sự kiện" options={EVENTS.filter((e) => e.mail).map((e) => ({ value: e.mail as MailEventKey, label: e.label }))} value={sel} onChange={setSel} />
        {draft && (
          <div className="form-grid" style={{ marginTop: 12 }}>
            <Field label="Tiêu đề mail" htmlFor="em-s" full hint={`Có thể dùng: ${MAIL_VARS[sel].join(', ')}`}>
              <Input id="em-s" maxLength={150} disabled={!canEdit} value={draft.subject} onChange={(e) => set({ subject: e.target.value })} />
            </Field>
            <Field label="Nội dung" htmlFor="em-i" full hint="Dòng trống tách đoạn.">
              <Textarea id="em-i" rows={5} maxLength={2000} disabled={!canEdit} value={draft.intro} onChange={(e) => set({ intro: e.target.value })} />
            </Field>
            <Field label="Chữ cuối mail" htmlFor="em-f" full>
              <Textarea id="em-f" rows={2} maxLength={1000} disabled={!canEdit} value={draft.footer} onChange={(e) => set({ footer: e.target.value })} />
            </Field>
            <div className="full">
              {sel === 'new_contract' && (
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" disabled={!canEdit} checked={draft.attach} onChange={(e) => set({ attach: e.target.checked })} />
                  Đính kèm file PDF hợp đồng
                </label>
              )}
              {isTicketMail(sel) && <div className="hint-muted">File PDF phiếu đã ký luôn được đính kèm.</div>}
              <div className="hint-muted">Xem trước tiêu đề "{label}": <strong>{fillMail(draft.subject, MAIL_SAMPLE)}</strong></div>
              {!mail?.[sel].enabled && <div className="hint-muted">Mail của sự kiện này đang tắt, tích ở bảng trên để bật.</div>}
            </div>
            {canEdit && <div className="full" style={{ display: 'flex', justifyContent: 'flex-end' }}><Button variant="primary" disabled={busy || !draft.subject.trim() || !draft.intro.trim()} onClick={saveDraft}>{busy ? 'Đang lưu...' : 'Lưu mẫu mail'}</Button></div>}
          </div>
        )}
      </Panel>
      <div className="hint-muted" style={{ marginTop: 8 }}>Mẫu tin Zalo, tham số và mốc ngày chỉnh ở <Link to="/settings/zns">tab Zalo</Link>.</div>
    </>
  )
}
