import { USE_MOCK, api } from './api'
import { decodeCsv, parseInbodyCsv, type InbodyImportRow } from './inbodyImport'

export interface DirHandle {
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

export const folderSupported = () => USE_MOCK || typeof window !== 'undefined' && 'showDirectoryPicker' in window
const mockDir = { name: 'mock', values: async function* () {} } as DirHandle
export const getSavedDir = () => (USE_MOCK ? Promise.resolve(mockDir) : kv<DirHandle | undefined>('readonly', (s) => s.get('dir')).catch(() => undefined))
export const saveDir = (h: DirHandle) => kv('readwrite', (s) => s.put(h, 'dir'))
export const pickDir = () => (window as unknown as { showDirectoryPicker(o: { mode: 'read' }): Promise<DirHandle> }).showDirectoryPicker({ mode: 'read' })

const SEEN = 'gymhub.inbody.seen'
const BIRTH_DONE = 'gymhub.inbody.birthfill.v1'
const seenMap = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '{}') } catch { return {} } }

export interface ScanResult { files: number; imported: number; duplicate: number; birth_filled: number; skipped: number; unmatched: string[]; bad: string[] }

export async function scanInbodyDir(dir: DirHandle, all: boolean): Promise<ScanResult> {
  if (USE_MOCK) {
    const at = new Date().toISOString()
    const n = Number(sessionStorage.getItem('mock.inbody.n') ?? 0) + 1
    sessionStorage.setItem('mock.inbody.n', String(n))
    const { data } = await api.post<{ data: { imported: number; duplicate: number; birth_filled?: number; unmatched: string[] } }>('/members/inbody/import', { rows: [{ phone: '0919135770', measured_on: at.slice(0, 10), measured_at: at, weight: 74 - n, height: 155, body_fat: 35 - n * 0.3, muscle: 22 + n * 0.2 }] })
    return { files: 1, imported: data.data.imported, duplicate: data.data.duplicate, birth_filled: 0, skipped: 0, unmatched: data.data.unmatched, bad: [] }
  }
  if (dir.queryPermission && (await dir.queryPermission({ mode: 'read' })) !== 'granted') {
    if (!dir.requestPermission || (await dir.requestPermission({ mode: 'read' })) !== 'granted') throw new Error('Cần cấp quyền đọc thư mục')
  }
  const firstBirthRun = !localStorage.getItem(BIRTH_DONE)
  const seen = all || firstBirthRun ? {} : seenMap()
  const rows: InbodyImportRow[] = []
  const mark: Record<string, number> = {}
  const out: ScanResult = { files: 0, imported: 0, duplicate: 0, birth_filled: 0, skipped: 0, unmatched: [], bad: [] }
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
    const { data } = await api.post<{ data: { imported: number; duplicate: number; birth_filled?: number; unmatched: string[] } }>('/members/inbody/import', { rows: rows.slice(i, i + 200) })
    out.imported += data.data.imported
    out.duplicate += data.data.duplicate
    out.birth_filled += data.data.birth_filled ?? 0
    data.data.unmatched.forEach((p) => unmatched.add(p))
  }
  out.unmatched = [...unmatched]
  localStorage.setItem(BIRTH_DONE, '1')
  localStorage.setItem(SEEN, JSON.stringify({ ...seenMap(), ...mark }))
  return out
}
