import { useEffect, useState } from 'react'
import { apiError } from '../lib/errors'
import { folderSupported, getSavedDir, pickDir, saveDir, scanInbodyDir, type DirHandle, type ScanResult } from '../lib/inbodyFolder'
import { Button, Panel, useToast } from './ui'

export default function InbodyFolder() {
  const onToast = useToast()
  const [dir, setDir] = useState<DirHandle | null>(null)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<ScanResult | null>(null)
  const [err, setErr] = useState('')
  const supported = folderSupported()

  useEffect(() => { if (supported) getSavedDir().then((h) => h && setDir(h)) }, [supported])

  const choose = async () => {
    setErr('')
    try {
      const h = await pickDir()
      await saveDir(h)
      setDir(h)
      setRes(null)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErr('Không mở được thư mục')
    }
  }

  const scan = async (all: boolean) => {
    if (!dir) return
    setBusy(true)
    setErr('')
    try {
      const out = await scanInbodyDir(dir, all)
      setRes(out)
      onToast(`Đã nhập ${out.imported} kết quả InBody`)
    } catch (e) {
      setErr(e instanceof Error && !('response' in e) ? e.message : apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Máy InBody">
      <details className="cell-sub" style={{ marginTop: -8 }}><summary style={{ cursor: 'pointer' }}>Cách hoạt động</summary><p style={{ margin: '6px 0 0' }}>Chọn thư mục máy InBody xuất file CSV. Mỗi file là một lần đo, lấy ngày đo trong file. Hệ thống dò hội viên chỉ theo số điện thoại (ô Mobile Number hoặc Phone Number trên máy InBody) và lưu cân nặng, chiều cao, mỡ, cơ vào hồ sơ để vẽ biểu đồ. File trùng lần đo sẽ được bỏ qua. Cần dùng Chrome hoặc Edge trên máy tính nối với máy InBody.</p></details>
      {!supported && <div className="form-error" role="alert">Trình duyệt này không hỗ trợ chọn thư mục. Hãy dùng Chrome hoặc Edge.</div>}
      {err && <div className="form-error" role="alert">{err}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        <span className="cell-main">{dir ? `Thư mục: ${dir.name}` : 'Chưa chọn thư mục'}</span>
        <Button onClick={choose} disabled={!supported}>{dir ? 'Đổi thư mục' : 'Chọn thư mục'}</Button>
        <Button variant="primary" disabled={!dir || busy} onClick={() => scan(false)}>{busy ? 'Đang cập nhật...' : 'Cập nhật'}</Button>
        <Button disabled={!dir || busy} onClick={() => scan(true)}>Nhập lại tất cả file</Button>
      </div>
      {res && (
        <div style={{ marginTop: 12 }}>
          <div>Đọc {res.files} file: nhập mới <b>{res.imported}</b>, trùng {res.duplicate}, bổ sung năm sinh <b>{res.birth_filled}</b> hội viên, bỏ qua {res.skipped} dòng lỗi.</div>
          {res.unmatched.length > 0 && <div className="cell-sub">Không thấy hội viên với SĐT: {res.unmatched.join(', ')}</div>}
          {res.bad.length > 0 && <div className="cell-sub">File không đọc được: {res.bad.join('; ')}</div>}
        </div>
      )}
    </Panel>
  )
}
