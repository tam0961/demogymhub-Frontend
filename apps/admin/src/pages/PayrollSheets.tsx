import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDateTime } from '../lib/format'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { Button, Chip, Field, Input, Panel } from '../components/ui'

interface SheetStaff { user_id: string; name: string; url: string | null; error: string | null }
interface SheetsView { month: string; configured: boolean; status: 'running' | 'done' | 'error' | null; at: string | null; url: string | null; error: string | null; staff: SheetStaff[] }

export function PayrollSheetsSection({ month, nonce }: { month: string; nonce: number }) {
  const toast = useToast()
  const [view, setView] = useState<SheetsView | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<{ data: SheetsView }>('/payroll/sheets', { params: { month } })
      setView(data.data)
      setErr('')
    } catch (e) {
      setErr(apiError(e).message)
    }
  }, [month])

  useEffect(() => { load() }, [load, nonce])
  useEffect(() => {
    if (view?.status !== 'running') return
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [view?.status, load])

  const retry = async () => {
    setBusy(true)
    try {
      await api.post('/payroll/sheets/retry', { month })
      await load()
    } catch (e) {
      toast(apiError(e).message, true)
    } finally {
      setBusy(false)
    }
  }

  if (err) return <Panel title="Google Sheet lương tháng"><div className="form-error" role="alert">{err}</div></Panel>
  if (!view) return null
  const running = view.status === 'running'
  const retryBtn = view.configured ? <Button disabled={busy || running} onClick={retry}>{view.status ? 'Tạo lại sheet' : 'Tạo sheet'}</Button> : undefined
  return (
    <Panel title="Google Sheet lương tháng" count={view.status === 'done' ? `${view.staff.filter((s) => s.url).length}/${view.staff.length} tab` : undefined}>
      {retryBtn && <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>{retryBtn}</div>}
      {!view.configured && <p className="hint-muted">Chưa cấu hình. Vào Cài đặt lương, mục "Google Sheet lương tháng" để dán Apps Script và chọn thư mục Drive, sau đó quay lại đây bấm "Tạo sheet".</p>}
      {view.configured && !view.status && <p className="hint-muted">Chưa tạo sheet cho tháng này. Bấm "Tạo sheet".</p>}
      {running && <p className="hint-muted" role="status">Đang tạo sheet, vui lòng đợi...</p>}
      {view.status === 'error' && <div className="form-error" role="alert">Không tạo được sheet: {view.error}</div>}
      {view.status === 'done' && (
        <>
          {view.url && <p><a href={view.url} target="_blank" rel="noreferrer"><b>Mở Google Sheet tháng {month}</b></a> <span className="cell-sub">tạo lúc {view.at ? fmtDateTime(view.at) : ''}. Tab "Tổng hợp" và mỗi nhân viên một tab.</span></p>}
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nhân viên</th><th>Tab</th></tr></thead>
              <tbody>
                {view.staff.map((s) => (
                  <tr key={s.user_id}>
                    <td>{s.name}</td>
                    <td>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">Mở tab</a> : <Chip tone="bad">{s.error ?? 'Chưa có'}</Chip>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  )
}

export function PayrollSheetSettings({ canManage }: { canManage: boolean }) {
  const toast = useToast()
  const [url, setUrl] = useState('')
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [code, setCode] = useState('')

  useEffect(() => {
    api.get<{ data: { url: string; folder_id: string } }>('/payroll/sheet-config')
      .then(({ data }) => { setUrl(data.data.url); setFolder(data.data.folder_id) })
      .catch((e) => setErr(apiError(e).message))
  }, [])

  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      const { data } = await api.put<{ data: { url: string; folder_id: string } }>('/payroll/sheet-config', { url: url.trim(), folder: folder.trim() })
      setUrl(data.data.url)
      setFolder(data.data.folder_id)
      toast('Đã lưu cấu hình sheet lương')
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const showScript = async () => {
    try {
      const { data } = await api.get<{ data: { code: string } }>('/payroll/sheet-script')
      setCode(data.data.code)
    } catch (e) {
      setErr(apiError(e).message)
    }
  }

  return (
    <>
      <Panel title="Google Sheet lương tháng" note={canManage ? <Button onClick={showScript}>Xem mã Apps Script</Button> : undefined}>
        <p className="hint-muted">Khi bấm Chốt lương, app tạo một Google Sheet cho tháng đó (một tab tổng hợp, mỗi nhân viên một tab) liệt kê doanh số, thực thu hưởng hoa hồng. Với PT còn có khách đã tập, tên gói, số buổi trong tháng, đơn giá mỗi buổi và thành tiền.</p>
        <div className="form-grid">
          <Field label="Địa chỉ Web app Apps Script" htmlFor="ps-url" hint="Dạng https://script.google.com/macros/s/.../exec">
            <Input id="ps-url" inputMode="url" value={url} disabled={!canManage} maxLength={400} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          <Field label="Thư mục Google Drive chứa sheet" htmlFor="ps-folder" hint="Dán link thư mục hoặc mã thư mục. Để trống thì lưu ở Drive gốc.">
            <Input id="ps-folder" value={folder} disabled={!canManage} maxLength={300} onChange={(e) => setFolder(e.target.value)} />
          </Field>
        </div>
        {err && <div className="form-error" role="alert">{err}</div>}
        {canManage && <div style={{ display: 'flex', justifyContent: 'flex-end' }}><Button variant="primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu'}</Button></div>}
      </Panel>
      {code && (
        <Modal title="Apps Script tạo sheet lương" onClose={() => setCode('')} footer={<><Button onClick={() => { navigator.clipboard?.writeText(code).then(() => toast('Đã sao chép mã')).catch(() => {}) }}>Sao chép mã</Button><Button variant="primary" onClick={() => setCode('')}>Đóng</Button></>}>
          <ol style={{ margin: '0 0 12px', paddingLeft: 20, display: 'grid', gap: 4 }}>
            <li>Mở script.google.com bằng Gmail chủ Drive, bấm Dự án mới.</li>
            <li>Xóa mã mẫu, dán đoạn mã bên dưới (bấm "Sao chép mã"), bấm Lưu.</li>
            <li>Bấm Triển khai, Triển khai mới, loại Ứng dụng web. Thực thi bằng tài khoản của bạn, người có quyền truy cập là Bất kỳ ai. Cấp quyền Drive và Sheets khi được hỏi.</li>
            <li>Sao chép địa chỉ Web app (kết thúc bằng /exec), dán vào ô phía trên rồi bấm Lưu.</li>
          </ol>
          <textarea className="input" readOnly rows={12} value={code} aria-label="Mã Apps Script" style={{ fontFamily: 'monospace', fontSize: 12 }} onFocus={(e) => e.currentTarget.select()} />
        </Modal>
      )}
    </>
  )
}
