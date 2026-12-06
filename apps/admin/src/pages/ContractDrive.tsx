import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDateTime } from '../lib/format'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { Button, Field, Input, Panel } from '../components/ui'

interface FileInfo { stored: boolean; drive_configured: boolean; drive_url: string | null; drive_error: string | null; at: string | null }

export function ContractDriveStatus({ contractId, signed }: { contractId: string; signed: boolean }) {
  const toast = useToast()
  const [info, setInfo] = useState<FileInfo | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api.get<{ data: FileInfo }>(`/contracts/${contractId}/file`).then((r) => setInfo(r.data.data)).catch(() => setInfo(null))
  }, [contractId])
  useEffect(() => { if (signed) load() }, [signed, load])

  const retry = async () => {
    setBusy(true)
    try {
      await api.post(`/contracts/${contractId}/file/retry`)
      load()
    } catch (e) {
      toast(apiError(e).message, true)
    } finally {
      setBusy(false)
    }
  }

  if (!signed || !info || !info.stored) return null
  return (
    <>
      <dt>File PDF</dt>
      <dd>
        <span>Đã lưu trên hệ thống{info.at ? ` (${fmtDateTime(info.at)})` : ''}. </span>
        {info.drive_url && <a href={info.drive_url} target="_blank" rel="noreferrer">Mở bản trên Google Drive</a>}
        {!info.drive_url && info.drive_configured && (
          <>
            <span className="text-bad">{info.drive_error ? `Chưa lên Drive: ${info.drive_error}` : 'Chưa lên Drive'}</span>{' '}
            <Button small disabled={busy} onClick={retry}>{busy ? 'Đang gửi...' : 'Gửi lại lên Drive'}</Button>
          </>
        )}
      </dd>
    </>
  )
}

export function ContractDriveSettings({ canManage }: { canManage: boolean }) {
  const toast = useToast()
  const [url, setUrl] = useState('')
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [code, setCode] = useState('')

  useEffect(() => {
    if (!canManage) return
    api.get<{ data: { url: string; folder_id: string } }>('/contracts/drive-config')
      .then(({ data }) => { setUrl(data.data.url); setFolder(data.data.folder_id) })
      .catch((e) => setErr(apiError(e).message))
  }, [canManage])

  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      const { data } = await api.put<{ data: { url: string; folder_id: string } }>('/contracts/drive-config', { url: url.trim(), folder: folder.trim() })
      setUrl(data.data.url)
      setFolder(data.data.folder_id)
      toast('Đã lưu cấu hình Drive hợp đồng')
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const showScript = async () => {
    try {
      const { data } = await api.get<{ data: { code: string } }>('/contracts/drive-script')
      setCode(data.data.code)
    } catch (e) {
      setErr(apiError(e).message)
    }
  }

  if (!canManage) return null
  return (
    <>
      <div style={{ marginTop: 16 }}>
        <Panel title="Lưu PDF hợp đồng lên Google Drive" note={<Button onClick={showScript}>Xem mã Apps Script</Button>}>
          <p className="hint-muted">Khi hợp đồng được ký, hệ thống tạo file PDF và giữ trong hệ thống. Nếu cấu hình bên dưới, file còn được sao lưu vào Drive của bạn (riêng tư, chỉ chủ Drive xem được).</p>
          <div className="form-grid">
            <Field label="Địa chỉ Web app Apps Script" htmlFor="cd-url" hint="Dạng https://script.google.com/macros/s/.../exec">
              <Input id="cd-url" inputMode="url" value={url} maxLength={400} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <Field label="Thư mục Google Drive chứa hợp đồng" htmlFor="cd-folder" hint="Dán link thư mục hoặc mã thư mục. Hợp đồng đã ký được xếp vào thư mục con theo tháng (ví dụ 12/2026), file mẫu mới nhất nằm ngay ở thư mục này. Để trống thì tạo thư mục mới ở Drive gốc.">
              <Input id="cd-folder" value={folder} maxLength={300} onChange={(e) => setFolder(e.target.value)} />
            </Field>
          </div>
          {err && <div className="form-error" role="alert">{err}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}><Button variant="primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu'}</Button></div>
        </Panel>
      </div>
      {code && (
        <Modal title="Apps Script lưu hợp đồng" onClose={() => setCode('')} footer={<><Button onClick={() => { navigator.clipboard?.writeText(code).then(() => toast('Đã sao chép mã')).catch(() => {}) }}>Sao chép mã</Button><Button variant="primary" onClick={() => setCode('')}>Đóng</Button></>}>
          <ol style={{ margin: '0 0 12px', paddingLeft: 20, display: 'grid', gap: 4 }}>
            <li>Mở script.google.com bằng Gmail chủ Drive, bấm Dự án mới.</li>
            <li>Xóa mã mẫu, dán đoạn mã bên dưới (bấm "Sao chép mã"), bấm Lưu.</li>
            <li>Bấm Triển khai, Triển khai mới, loại Ứng dụng web. Thực thi bằng tài khoản của bạn, người có quyền truy cập là Bất kỳ ai. Cấp quyền Drive khi được hỏi.</li>
            <li>Sao chép địa chỉ Web app (kết thúc bằng /exec), dán vào ô phía trên rồi bấm Lưu.</li>
          </ol>
          <textarea className="input" readOnly rows={12} value={code} aria-label="Mã Apps Script" style={{ fontFamily: 'monospace', fontSize: 12 }} onFocus={(e) => e.currentTarget.select()} />
        </Modal>
      )}
    </>
  )
}
