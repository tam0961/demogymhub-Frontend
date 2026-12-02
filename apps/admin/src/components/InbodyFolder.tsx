import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { decodeCsv, parseInbodyCsv, type InbodyImportRow } from '../lib/inbodyImport'
import { Button, Panel, useToast } from './ui'

interface DirHandle {
  name: string
  values(): AsyncIterable<{ kind: string; name: string; getFile(): Promise<File> }>
  queryPermission?(o: { mode: 'read' }): Promise<string>
  requestPermission?(o: { mode: 'read' }): Promise<string>
}
const DB = 'gymhub-inbody'
const openDb = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})
const kv = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await openDb()
  return new Promise<T>((res, rej) => {
    const r = f(db.transaction('kv', mode).objectStore('kv'))
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
const SEEN = 'gymhub.inbody.seen'
const seenMap = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '{}') } catch { return {} } }

interface Result { files: number; imported: number; duplicate: number; skipped: number; unmatched: string[]; bad: string[] }

export default function InbodyFolder() {
  const onToast = useToast()
  const [dir, setDir] = useState<DirHandle | null>(null)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<Result | null>(null)
  const [err, setErr] = useState('')
  const supported = typeof window !== 'undefined' && 'showDirectoryPicker' in window

  useEffect(() => { if (supported) kv<DirHandle | undefined>('readonly', (s) => s.get('dir')).then((h) => h && setDir(h)).catch(() => {}) }, [supported])

  const choose = async () => {
    setErr('')
    try {
      const h = await (window as unknown as { showDirectoryPicker(o: { mode: 'read' }): Promise<DirHandle> }).showDirectoryPicker({ mode: 'read' })
      await kv('readwrite', (s) => s.put(h, 'dir'))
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
      if (dir.queryPermission && (await dir.queryPermission({ mode: 'read' })) !== 'granted') {
        if (!dir.requestPermission || (await dir.requestPermission({ mode: 'read' })) !== 'granted') { setErr('Cần cấp quyền đọc thư mục'); return }
      }
      const seen = all ? {} : seenMap()
      const rows: InbodyImportRow[] = []
      const mark: Record<string, number> = {}
      const out: Result = { files: 0, imported: 0, duplicate: 0, skipped: 0, unmatched: [], bad: [] }
      for await (const e of dir.values()) {
        if (e.kind !== 'file' || !/\.csv$/i.test(e.name)) continue
        const f = await e.getFile()
        if (seen[e.name] === f.lastModified) continue
        const p = parseInbodyCsv(decodeCsv(await f.arrayBuffer()))
        if (p.missing.length) { out.bad.push(`${e.name} (thiếu cột: ${p.missing.join(', ')})`); continue }
        out.files++
        out.skipped += p.skipped
        rows.push(...p.rows)
        mark[e.name] = f.lastModified
      }
      const unmatched = new Set<string>()
      for (let i = 0; i < rows.length; i += 200) {
        const { data } = await api.post<{ data: { imported: number; duplicate: number; unmatched: string[] } }>('/members/inbody/import', { rows: rows.slice(i, i + 200) })
        out.imported += data.data.imported
        out.duplicate += data.data.duplicate
        data.data.unmatched.forEach((p) => unmatched.add(p))
      }
      out.unmatched = [...unmatched]
      localStorage.setItem(SEEN, JSON.stringify({ ...seenMap(), ...mark }))
      setRes(out)
      onToast(`Đã nhập ${out.imported} kết quả InBody`)
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Máy InBody">
      <p className="cell-sub">
        Chọn thư mục máy InBody xuất file CSV. Mỗi file là một lần đo, lấy ngày đo trong file. Hệ thống dò hội viên chỉ theo số điện thoại (ô Mobile Number hoặc Phone Number trên máy InBody) và lưu cân nặng, chiều cao, mỡ, cơ vào hồ sơ để vẽ biểu đồ. File trùng lần đo sẽ được bỏ qua. Cần dùng Chrome hoặc Edge trên máy tính nối với máy InBody.
      </p>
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
          <div>Đọc {res.files} file: nhập mới <b>{res.imported}</b>, trùng {res.duplicate}, bỏ qua {res.skipped} dòng lỗi.</div>
          {res.unmatched.length > 0 && <div className="cell-sub">Không thấy hội viên với SĐT: {res.unmatched.join(', ')}</div>}
          {res.bad.length > 0 && <div className="cell-sub">File không đọc được: {res.bad.join('; ')}</div>}
        </div>
      )}
    </Panel>
  )
}
