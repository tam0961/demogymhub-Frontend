import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { usePermission } from '../context/usePermission'
import { Button, Field, Input, Panel, SectionTitle, Textarea, useToast } from '../components/ui'

export type CustomerMailCfg = { auto_send: boolean; subject: string; intro: string; footer: string }
export const MAIL_VARS = '{{loai_phieu}}, {{ma_hop_dong}}, {{ten_hoi_vien}}'

export const fillMail = (tpl: string, v: Record<string, string>) => tpl.replace(/\{\{(\w+)\}\}/g, (m, k: string) => v[k] ?? m)

export default function CustomerMailSettings({ embedded = false }: { embedded?: boolean }) {
  const toast = useToast()
  const { can } = usePermission()
  const canEdit = can('system.manage_settings')
  const [cfg, setCfg] = useState<CustomerMailCfg>({ auto_send: true, subject: '', intro: '', footer: '' })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.get<{ data: CustomerMailCfg }>('/settings/customer-mail').then((r) => setCfg(r.data.data)).catch(() => setErr('Không tải được cấu hình')).finally(() => setLoading(false))
  }, [])

  const set = <K extends keyof CustomerMailCfg>(k: K, v: CustomerMailCfg[K]) => setCfg((c) => ({ ...c, [k]: v }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const r = await api.put<{ data: CustomerMailCfg }>('/settings/customer-mail', cfg)
      setCfg(r.data.data)
      toast('Đã lưu cấu hình mail gửi khách')
    } catch (e2) {
      setErr(apiError(e2).message)
    } finally {
      setBusy(false)
    }
  }

  const off = loading || !canEdit
  const sample = { loai_phieu: 'Phiếu bảo lưu', loai_phieu_thuong: 'phiếu bảo lưu', ma_hop_dong: 'HD00178', ten_hoi_vien: 'Nguyễn Văn A' }

  return (
    <>
      {embedded && <SectionTitle title="Mail gửi khách" />}
      <Panel title="Mail phiếu bảo lưu, chuyển nhượng, nâng cấp">
        <form className="form-grid" onSubmit={save}>
          {err && <div className="form-error full" role="alert">{err}</div>}
          <div className="full">
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" disabled={off} checked={cfg.auto_send} onChange={(e) => set('auto_send', e.target.checked)} />
              Tự gửi PDF cho khách ngay sau khi khách ký trên iPad
            </label>
            <div className="hint-muted">Tắt thì chỉ lưu PDF, nhân viên gửi tay bằng nút "Gửi mail" trong danh sách phiếu.</div>
          </div>
          <Field label="Tiêu đề mail" htmlFor="cm-subject" full hint={`Có thể dùng: ${MAIL_VARS}. Nhân viên vẫn sửa được khi gửi tay.`}>
            <Input id="cm-subject" maxLength={150} disabled={off} value={cfg.subject} onChange={(e) => set('subject', e.target.value)} />
          </Field>
          <Field label="Lời chào và nội dung" htmlFor="cm-intro" full hint="Dòng trống tách đoạn. Dùng được các biến trên và {{loai_phieu_thuong}}.">
            <Textarea id="cm-intro" rows={5} maxLength={2000} disabled={off} value={cfg.intro} onChange={(e) => set('intro', e.target.value)} />
          </Field>
          <Field label="Chữ cuối mail" htmlFor="cm-footer" full>
            <Textarea id="cm-footer" rows={2} maxLength={1000} disabled={off} value={cfg.footer} onChange={(e) => set('footer', e.target.value)} />
          </Field>
          <div className="full">
            <div className="hint-muted">Xem trước tiêu đề: <strong>{fillMail(cfg.subject, sample)}</strong></div>
          </div>
          {canEdit && <div className="full" style={{ display: 'flex', justifyContent: 'flex-end' }}><Button type="submit" variant="primary" disabled={busy || loading || !cfg.subject.trim() || !cfg.intro.trim()}>{busy ? 'Đang lưu...' : 'Lưu'}</Button></div>}
        </form>
      </Panel>
    </>
  )
}
