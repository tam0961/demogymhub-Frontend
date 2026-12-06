import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { Button, Field, Input, PageHeader, SectionTitle, Panel, Select, useToast } from '../components/ui'
import type { InvoiceCfg, InvoiceCfgResp } from '../types'

type TextDef = { key: keyof InvoiceCfg; label: string; hint?: string; full?: boolean; max: number }
const TOP: TextDef[] = [
  { key: 'base', label: 'Địa chỉ máy chủ Viettel', hint: 'Bắt đầu bằng https://', full: true, max: 200 },
  { key: 'supplierCode', label: 'Mã số thuế dùng trong đường dẫn (supplierCode)', max: 14 },
  { key: 'sellerTaxCode', label: 'Mã số thuế bên bán', max: 14 },
  { key: 'invoiceType', label: 'Loại hóa đơn', max: 10 },
  { key: 'templateCode', label: 'Mẫu số', max: 20 },
  { key: 'user', label: 'Tài khoản API', max: 60 },
]
const SELLER: TextDef[] = [
  { key: 'sellerName', label: 'Tên bên bán', full: true, max: 120 },
  { key: 'sellerAddress', label: 'Địa chỉ bên bán', full: true, max: 200 },
  { key: 'sellerPhone', label: 'Điện thoại bên bán', max: 15 },
  { key: 'sellerEmail', label: 'Email bên bán', max: 100 },
]

export default function InvoiceSettings({ embedded = false }: { embedded?: boolean }) {
  const toast = useToast()
  const [resp, setResp] = useState<InvoiceCfgResp | null>(null)
  const [form, setForm] = useState<InvoiceCfg | null>(null)
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<{ data: InvoiceCfgResp }>('/invoices/config')
      setResp(data.data)
      setForm(data.data.cfg)
    } catch (e) {
      setErr(apiError(e).message)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  if (!form || !resp) return <><PageHeader title="Hóa đơn VAT" />{err ? <div className="form-error" role="alert">{err}</div> : <p className="cell-sub">Đang tải...</p>}</>

  const set = (patch: Partial<InvoiceCfg>) => setForm((f) => (f ? { ...f, ...patch } : f))

  const field = (t: TextDef) => (
    <Field key={t.key} label={t.label} htmlFor={`inv-${t.key}`} hint={t.hint} full={t.full}>
      <Input id={`inv-${t.key}`} maxLength={t.max} value={String(form[t.key] ?? '')} onChange={(e) => set({ [t.key]: e.target.value } as Partial<InvoiceCfg>)} />
    </Field>
  )

  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      const { data } = await api.put<{ data: InvoiceCfgResp }>('/invoices/config', { ...form, pass: pass || undefined })
      setResp(data.data)
      setForm(data.data.cfg)
      setPass('')
      toast('Đã lưu thiết lập hóa đơn VAT')
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {embedded ? <SectionTitle title="Hóa đơn VAT" sub={"Viettel S-Invoice, chỉ chủ xem và sửa"} /> : <PageHeader title="Hóa đơn VAT" sub="Viettel S-Invoice, chỉ chủ xem và sửa" />}
      {err && <div className="form-error" role="alert">{err}</div>}
      <div className="bank-half"><Panel title="Kết nối Viettel S-Invoice">
        <label className="check" style={{ display: 'block', margin: '4px 0 8px' }}>
          <input type="checkbox" checked={form.live} onChange={(e) => set({ live: e.target.checked })} /> Phát hành thật (gửi cho Viettel)
        </label>
        {form.live ? (
          <div className="view-note" role="note">
            Viettel chỉ nhận lệnh từ địa chỉ IP đã đăng ký, nên chỉ phát hành được từ máy chủ VPS có IP cố định đã đăng ký với Viettel. Phần gửi thật chưa từng được thử với Viettel thật, hãy thử trên môi trường demo trước.
          </div>
        ) : (
          <p className="cell-sub">Đang ở chế độ chạy thử: chỉ tính và kiểm tra, không gửi gì cho Viettel.</p>
        )}
        <div className="form-grid">
          {TOP.map(field)}
          <Field label="Mật khẩu API" htmlFor="inv-pass" hint={resp.has_pass ? 'Đã lưu, để trống để giữ nguyên. Không hiển thị lại.' : 'Chưa lưu mật khẩu.'}>
            <Input id="inv-pass" type="password" autoComplete="new-password" maxLength={100} value={pass} onChange={(e) => setPass(e.target.value)} />
          </Field>
          {SELLER.map(field)}
          <Field label="Thuế suất mặc định (%)" htmlFor="inv-vat">
            <Select id="inv-vat" value={String(form.vat)} onChange={(e) => set({ vat: Number(e.target.value) })}>
              {resp.vat_rates.map((r) => <option key={r} value={r}>{r}%</option>)}
            </Select>
          </Field>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <Button variant="primary" disabled={busy} onClick={save}>{busy ? 'Đang lưu...' : 'Lưu thiết lập'}</Button>
        </div>
      </Panel></div>
    </>
  )
}
