export interface InbodyImportRow { phone: string; birth_year?: number; measured_on: string; measured_at?: string; weight: number; height: number; body_fat: number; muscle: number }

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/^\d+ /, '')

export function decodeCsv(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf)
  return new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '')
}

export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c
    } else if (c === '"') q = true
    else if (c === delim) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur); cur = ''
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
    } else cur += c
  }
  row.push(cur)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

const FIELDS: Record<'measured_on' | 'weight' | 'height' | 'body_fat' | 'muscle', string[]> = {
  measured_on: ['test date time', 'test date', 'datetimes', 'date', 'ngay do', 'ngay'],
  weight: ['weight', 'can nang'],
  height: ['height', 'chieu cao'],
  body_fat: ['pbf', 'percent body fat', 'ty le mo'],
  muscle: ['smm', 'skeletal muscle mass', 'khoi luong co'],
}
const BIRTH_FIELDS = ['date of birth', 'birth date', 'birthday', 'ngay sinh', 'nam sinh']
const PHONE_FIELDS = ['id', 'mobile number', 'phone number', 'tel', 'phone', 'so dien thoai', 'sdt']

function pickColumn(headers: string[], names: string[]): number {
  const h = headers.map(fold)
  for (const n of names) {
    const i = h.findIndex((x) => x === n || x.startsWith(`${n} `))
    if (i >= 0) return i
  }
  return -1
}

const phonesOf = (headers: string[]) => {
  const h = headers.map(fold)
  return PHONE_FIELDS.map((n) => h.findIndex((x) => x === n || x.startsWith(`${n} `))).filter((i, k, a) => i >= 0 && a.indexOf(i) === k)
}

const num = (s: string) => {
  const v = Number(String(s ?? '').replace(',', '.').replace(/[^\d.-]/g, ''))
  return Number.isFinite(v) ? v : NaN
}

export function toIsoDate(raw: string): string | null {
  const s = raw.trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = s.match(/^(\d{4})(\d{2})(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}

export function toIsoDateTime(raw: string): string | undefined {
  const s = raw.trim()
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/) ?? s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (!m) return undefined
  const p = (x: string | undefined) => (x ?? '00').padStart(2, '0')
  return `${m[1]}-${p(m[2])}-${p(m[3])}T${p(m[4])}:${p(m[5])}:${p(m[6])}+07:00`
}

export function parseInbodyCsv(text: string): { rows: InbodyImportRow[]; skipped: number; missing: string[] } {
  const all = parseCsv(text)
  if (all.length < 2) return { rows: [], skipped: 0, missing: [] }
  const headers = all[0]
  const idx = {} as Record<keyof typeof FIELDS, number>
  const missing: string[] = []
  for (const k of Object.keys(FIELDS) as (keyof typeof FIELDS)[]) {
    idx[k] = pickColumn(headers, FIELDS[k])
    if (idx[k] < 0) missing.push(k)
  }
  const phoneCols = phonesOf(headers)
  const birthCol = pickColumn(headers, BIRTH_FIELDS)
  if (!phoneCols.length) missing.unshift('phone')
  if (missing.length) return { rows: [], skipped: all.length - 1, missing }
  const rows: InbodyImportRow[] = []
  let skipped = 0
  for (const r of all.slice(1, 2)) {
    const date = toIsoDate(r[idx.measured_on] ?? '')
    const phone = phoneCols.map((i) => (r[i] ?? '').replace(/\D/g, '')).find((d) => d.length >= 9 && d.length <= 11) ?? ''
    const at = toIsoDateTime(r[idx.measured_on] ?? '')
    const by = birthCol >= 0 ? Number((r[birthCol] ?? '').trim().match(/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/)?.[1]) : NaN
    const o = { phone, ...(Number.isFinite(by) ? { birth_year: by } : {}), measured_on: date ?? '', ...(at ? { measured_at: at } : {}), weight: num(r[idx.weight]), height: num(r[idx.height]), body_fat: num(r[idx.body_fat]), muscle: num(r[idx.muscle]) }
    if (!date || !phone || [o.weight, o.height, o.body_fat, o.muscle].some((v) => !Number.isFinite(v))) { skipped++; continue }
    rows.push(o)
  }
  return { rows, skipped, missing: [] }
}
