import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { usePermission } from '../context/usePermission'
import { ContractDriveSettings } from './ContractDrive'
import { Button, Field, Input, PageHeader, SectionTitle, Panel, useToast } from '../components/ui'

export default function TermsSettings({ embedded = false }: { embedded?: boolean }) {
  const toast = useToast()
  const { can } = usePermission()
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.get<{ data: { url: string; text?: string } }>('/contracts/terms-url').then((r) => { setUrl(r.data.data.url); setText(r.data.data.text ?? '') }).catch(() => setErr('Không tải được cấu hình')).finally(() => setLoading(false))
  }, [])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const r = await api.put<{ data: { url: string; text: string } }>('/contracts/terms-url', { url: url.trim(), text })
      setUrl(r.data.data.url)
      setText(r.data.data.text)
      toast('Đã lưu điều khoản hợp đồng')
    } catch (e2) {
      setErr(apiError(e2).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {embedded ? <SectionTitle title="Điều khoản hợp đồng" /> : <PageHeader title="Điều khoản hợp đồng" />}
      <Panel title="Nội dung điều khoản hợp đồng">
        <form className="form-grid" onSubmit={save}>
          {err && <div className="form-error full" role="alert">{err}</div>}
          <Field label="Nội dung điều khoản" htmlFor="tm-text" full hint={`Hiện thẳng trên iPad khi ký. Khách phải kéo hết mới tick được ô đồng ý. Để trống thì iPad dùng liên kết bên dưới. ${text.length}/12000 ký tự.`}>
            <textarea id="tm-text" className="input" rows={14} maxLength={12000} disabled={loading || !can('system.manage_settings')} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="Liên kết (URL)" htmlFor="tm-url" full hint="Dự phòng khi chưa có nội dung ở trên: khách bấm chữ điều khoản trên iPad sẽ mở liên kết này. Để trống nếu chưa có.">
            <Input id="tm-url" type="url" inputMode="url" placeholder="https://" disabled={loading || !can('system.manage_settings')} value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          {url.trim() && <div className="full"><a href={url.trim()} target="_blank" rel="noopener noreferrer">Mở thử liên kết</a></div>}
          {can('system.manage_settings') && <div className="full" style={{ display: 'flex', justifyContent: 'flex-end' }}><Button type="submit" variant="primary" disabled={busy || loading}>{busy ? 'Đang lưu...' : 'Lưu'}</Button></div>}
        </form>
      </Panel>
      <ContractDriveSettings canManage={can('system.manage_settings')} />
    </>
  )
}
