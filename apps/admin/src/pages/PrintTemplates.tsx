import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { Button, Field, Input, PageHeader, SectionTitle, Panel, Tabs, useToast } from '../components/ui'
import { bodyHtml, isHtmlBody, renderDocHtml, textToHtml } from '../lib/printDoc'
import RichTemplateEditor from '../components/RichTemplateEditor'
import { ContractDriveSettings } from './ContractDrive'
import { usePermission } from '../context/usePermission'

export interface PrintTpl { key: string; title: string; body: string; is_default: boolean }

export const TEMPLATE_LABEL: Record<string, string> = {
  contract_member: 'Hợp đồng member',
  contract_pt: 'Hợp đồng PT',
  contract_pt_group: 'Hợp đồng PT nhóm',
  contract_deposit: 'Hợp đồng cọc',
  freeze_form: 'Phiếu bảo lưu',
  transfer_form: 'Phiếu chuyển nhượng',
  upgrade_form: 'Phiếu nâng cấp',
  receipt: 'Phiếu thu',
}
const ORDER = Object.keys(TEMPLATE_LABEL)
const DRIVE_TAB = 'drive'

export const PLACEHOLDERS: { key: string; label: string; sample: string }[] = [
  { key: 'chi_nhanh', label: 'Chi nhánh', sample: 'Chi nhánh Quận 7' },
  { key: 'ten_hoi_vien', label: 'Tên hội viên', sample: 'Nguyễn Văn An' },
  { key: 'ma_hoi_vien', label: 'Mã hội viên', sample: 'M000123' },
  { key: 'sdt', label: 'Số điện thoại', sample: '0903123456' },
  { key: 'ma_hop_dong', label: 'Mã hợp đồng', sample: 'HD-2026-0045' },
  { key: 'gioi_tinh', label: 'Giới tính', sample: 'Nam' },
  { key: 'ngay_sinh', label: 'Ngày sinh', sample: '05/03/1995' },
  { key: 'email', label: 'Email', sample: 'an@gmail.com' },
  { key: 'so_buoi', label: 'Số buổi', sample: '20' },
  { key: 'so_thang', label: 'Số tháng', sample: '12' },
  { key: 'loai_hop_dong', label: 'Loại hợp đồng', sample: 'Mới' },
  { key: 'gia_tri_goi', label: 'Giá trị gói tập', sample: '6.500.000 ₫' },
  { key: 'giam_gia', label: 'Giảm giá', sample: '650.000 ₫' },
  { key: 'phuong_thuc', label: 'Phương thức thanh toán', sample: 'Chuyển khoản' },
  { key: 'han_thanh_toan', label: 'Hạn thanh toán tiếp theo', sample: '19/12/2026' },
  { key: 'goi_tap', label: 'Gói tập', sample: 'PT 1:1 - 10 buổi' },
  { key: 'ngay_bat_dau', label: 'Ngày bắt đầu', sample: '19/11/2026' },
  { key: 'ngay_het_han', label: 'Ngày hết hạn', sample: '17/02/2027' },
  { key: 'han_su_dung', label: 'Hạn sử dụng gói PT', sample: '17/05/2027' },
  { key: 'ma_hd_member_tang_kem', label: 'Mã HĐ member tặng kèm', sample: 'HD-2026-0046' },
  { key: 'tong_tien', label: 'Tổng giá trị', sample: '5.850.000 ₫' },
  { key: 'da_thanh_toan', label: 'Đã thanh toán', sample: '2.000.000 ₫' },
  { key: 'con_thieu', label: 'Còn thiếu', sample: '3.850.000 ₫' },
  { key: 'nhan_vien_sale', label: 'Nhân viên sale', sample: 'Lễ tân Quận 7' },
  { key: 'pt_phu_trach', label: 'PT phụ trách', sample: 'Vũ Bảo Khánh' },
  { key: 'ngay_in', label: 'Ngày in', sample: '19/11/2026' },
  { key: 'so_ngay_bao_luu', label: 'Số ngày bảo lưu', sample: '30' },
  { key: 'ly_do', label: 'Lý do', sample: 'Đi công tác' },
  { key: 'bao_luu_tu', label: 'Bảo lưu từ ngày', sample: '04/08/2026' },
  { key: 'bao_luu_den', label: 'Bảo lưu đến ngày', sample: '04/08/2027' },
  { key: 'phi_bao_luu', label: 'Phí bảo lưu', sample: '500.000 ₫' },
  { key: 'so_buoi_con', label: 'Số buổi còn lại', sample: '9' },
  { key: 'so_ngay_con', label: 'Số ngày còn lại của gói', sample: '45' },
  { key: 'nguoi_nhan', label: 'Người nhận chuyển nhượng', sample: 'Trần Thị Bình' },
  { key: 'sdt_nguoi_nhan', label: 'SĐT người nhận', sample: '0987654321' },
  { key: 'nguoi_nhan_nam_sinh', label: 'Năm sinh người nhận', sample: '1995' },
  { key: 'phi_chuyen_nhuong', label: 'Phí chuyển nhượng', sample: '500.000 ₫' },
  { key: 'phi_nang_cap', label: 'Phí nâng cấp (khách đóng thêm)', sample: '1.500.000 ₫' },
  { key: 'ngay_nang_cap', label: 'Ngày nâng cấp', sample: '19/11/2026' },
  { key: 'ma_phieu_thu', label: 'Mã phiếu thu', sample: 'PTPAY744' },
  { key: 'ngay_thu', label: 'Ngày thu', sample: '19/11/2026 14:30' },
  { key: 'so_tien', label: 'Số tiền thu', sample: '2.000.000 ₫' },
  { key: 'hinh_thuc', label: 'Hình thức thanh toán', sample: 'Tiền mặt' },
  { key: 'nhan_vien_thu', label: 'Nhân viên thu', sample: 'Lê Thu Hà' },
]

function PageBreaks({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [dim, setDim] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setDim({ w: el.clientWidth, h: el.scrollHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [html])
  const pageH = dim.w ? (dim.w * 730) / 483 : 0
  const breaks = pageH ? Array.from({ length: Math.max(0, Math.ceil(dim.h / pageH) - 1) }, (_, i) => i + 1) : []
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      {breaks.map((n) => (
        <div key={n} aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: n * pageH, borderTop: '2px dashed #c2410c', pointerEvents: 'none', zIndex: 6 }}>
          <span style={{ position: 'absolute', right: 0, top: 2, background: '#fff7ed', color: '#c2410c', fontSize: 11, fontWeight: 700, padding: '1px 6px', borderRadius: 4 }}>Ngắt trang {n} / {n + 1}</span>
        </div>
      ))}
    </div>
  )
}

const sampleValues = () => Object.fromEntries(PLACEHOLDERS.map((p) => [p.key, p.sample]))
const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)

export default function PrintTemplates({ embedded = false }: { embedded?: boolean }) {
  const toast = useToast()
  const { can } = usePermission()
  const insertRef = useRef<((t: string) => void) | null>(null)
  const [rows, setRows] = useState<PrintTpl[]>([])
  const { tpl } = useParams()
  const navigate = useNavigate()
  const tab = tpl && (ORDER.includes(tpl) || tpl === DRIVE_TAB) ? tpl : ORDER[0]
  const [loaded, setLoaded] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [base, setBase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [versions, setVersions] = useState<{ index: number; title: string; saved_at: string }[]>([])

  const pick = useCallback((list: PrintTpl[], key: string) => {
    const t = list.find((r) => r.key === key)
    setTitle(t?.title ?? '')
    const b = t ? (isHtmlBody(t.body) ? t.body : textToHtml(t.body)) : ''
    setBody(b)
    setBase(b)
  }, [])

  useEffect(() => {
    api.get<{ data: PrintTpl[] }>('/settings/print-templates')
      .then((r) => { setRows(r.data.data); setLoaded(true) })
      .catch((e) => setError(apiError(e).message))
  }, [])
  useEffect(() => { if (loaded && tab !== DRIVE_TAB) pick(rows, tab) }, [loaded, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = rows.find((r) => r.key === tab)
  const dirty = !!current && (current.title !== title || base !== body)
  const loadVersions = useCallback((k: string) => {
    api.get<{ data: { index: number; title: string; saved_at: string }[] }>(`/settings/print-templates/${k}/versions`).then((r) => setVersions(r.data.data)).catch(() => setVersions([]))
  }, [])
  useEffect(() => { loadVersions(tab) }, [tab, loadVersions])
  const change = (k: string) => navigate(`/settings/contract/${k}`)
  const loadVersion = async (index: string) => {
    if (index === '') return
    try {
      const { data } = await api.get<{ data: { title: string; body: string } }>(`/settings/print-templates/${tab}/versions/${index}`)
      setTitle(data.data.title)
      setBody(isHtmlBody(data.data.body) ? data.data.body : textToHtml(data.data.body))
      toast('Đã mở bản cũ, bấm Lưu để dùng bản này làm mẫu')
    } catch (e) {
      setError(apiError(e).message)
    }
  }
  const replaceRow = (t: PrintTpl) => setRows((rs) => rs.map((r) => (r.key === t.key ? t : r)))

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const { data } = await api.put<{ data: PrintTpl & { drive?: { status: string; error?: string } } }>(`/settings/print-templates/${tab}`, { title: title.trim(), body })
      replaceRow(data.data)
      setBase(body)
      loadVersions(tab)
      const d = data.data.drive
      if (d?.status === 'ok') toast('Đã lưu mẫu, bản nháp đã lưu vào thư mục Drive')
      else if (d?.status === 'error') toast(`Đã lưu mẫu, chưa lưu được lên Drive: ${d.error ?? ''}`, true)
      else toast('Đã lưu mẫu in, chưa cấu hình Drive nên không có bản nháp trên Drive')
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    if (!window.confirm('Khôi phục mẫu in này về nội dung mặc định?')) return
    setBusy(true)
    try {
      const { data } = await api.delete<{ data: PrintTpl }>(`/settings/print-templates/${tab}`)
      replaceRow(data.data)
      setTitle(data.data.title)
      const b = isHtmlBody(data.data.body) ? data.data.body : textToHtml(data.data.body)
      setBody(b)
      setBase(b)
      toast('Đã khôi phục mẫu mặc định')
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const preview = () => {
    const w = window.open('', '_blank')
    if (!w) { toast('Trình duyệt đang chặn cửa sổ mới, hãy cho phép rồi thử lại', true); return }
    w.document.write(renderDocHtml(title, body, sampleValues(), true))
    w.document.close()
  }

  const printTest = () => {
    const w = window.open('', '_blank')
    if (!w) return
    const html = `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:14px/1.6 'Be Vietnam Pro',Arial,sans-serif;margin:40px}table{width:100%;border-collapse:collapse}td,th{padding:4px 8px;vertical-align:top}img{max-width:100%}p{margin:0 0 6px}</style>${bodyHtml(body, sampleValues())}`
    w.document.write(html)
    w.document.close()
    w.focus()
    w.print()
  }

  return (
    <>
      {embedded ? <SectionTitle title="Mẫu in" sub={"Nội dung hợp đồng và phiếu in cho hội viên. Chèn thông tin tự động bằng các thẻ dạng {{ten_hoi_vien}}."} /> : <PageHeader title="Mẫu in" sub="Nội dung hợp đồng và phiếu in cho hội viên. Chèn thông tin tự động bằng các thẻ dạng {{ten_hoi_vien}}." />}
      {error && <div className="form-error" role="alert">{error}</div>}
      <Tabs tabs={[...ORDER.map((k) => ({ value: k, label: TEMPLATE_LABEL[k] })), ...(can('system.manage_settings') ? [{ value: DRIVE_TAB, label: 'Thư mục hợp đồng' }] : [])]} value={tab} onChange={change} />
      {tab === DRIVE_TAB ? <ContractDriveSettings canManage={can('system.manage_settings')} /> : <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, alignItems: 'stretch', marginTop: 12 }}>
        <Panel title="Soạn mẫu" note={current?.is_default ? 'Đang dùng mặc định' : 'Đã tùy chỉnh'}>
          <div className="form-grid">
            <Field label="Tiêu đề" htmlFor="pt-title" full><Input id="pt-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></Field>
            {versions.length > 0 && (
              <Field label="Các bản đã lưu (bản mới nhất đang được dùng để tạo hợp đồng)" htmlFor="pt-versions" full>
                <select id="pt-versions" className="input" defaultValue="" onChange={(e) => { void loadVersion(e.target.value); e.target.value = '' }}>
                  <option value="">Mở bản cũ để xem hoặc dùng lại...</option>
                  {versions.map((v) => <option key={v.index} value={v.index}>{v.index === 0 ? 'Mới nhất' : `Bản cũ ${v.index}`} - {new Date(v.saved_at).toLocaleString('vi-VN')}</option>)}
                </select>
              </Field>
            )}
            <div className="full">
              <div className="hint-muted" style={{ marginBottom: 6 }}>Nội dung</div>
              <RichTemplateEditor value={body} onChange={setBody} insertRef={insertRef} />
            </div>
            <div className="full" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button onClick={reset} disabled={busy || current?.is_default}>Khôi phục mặc định</Button>
              <Button onClick={printTest}>In thử</Button>
              <Button onClick={preview}>Xem trước</Button>
              <Button variant="primary" onClick={save} disabled={busy || !dirty || !title.trim()}>{busy ? 'Đang lưu...' : 'Lưu'}</Button>
            </div>
          </div>
        </Panel>
        <Panel title="Xem trước (dữ liệu mẫu)" className="tpl-preview-panel">
          <div className="tpl-preview-fill">
            <div className="contract-sheet">
              <div className="doc-preview"><PageBreaks html={bodyHtml(body, sampleValues())} /></div>
            </div>
          </div>
        </Panel>
      </div>
      </>}
    </>
  )
}
