import { PACKAGE_CATEGORIES } from './format'
import { apiError } from './errors'
import type { PackageCategory, Pkg } from '../types'
import { makeMatcher } from './search'

export const IN_USE_TITLE = 'Gói đã có hợp đồng, không sửa được. Hãy tạo phiên bản mới.'

export function groupPackages(rows: Pkg[], showInactive: boolean, q = ''): Record<PackageCategory, Pkg[]> {
  const k = q.trim()
  const match = makeMatcher(k)
  const out = { member: [], pt_1on1: [], pt_1on2: [], pt_group: [] } as Record<PackageCategory, Pkg[]>
  rows.forEach((p) => {
    if (!showInactive && !p.active) return
    if (k && !match([p.name])) return
    out[p.display_group ?? p.category ?? 'member'].push(p)
  })
  return out
}

export const BOX_ORDER = PACKAGE_CATEGORIES

export type BoxKey = 'resident' | 'eco' | 'member' | 'pt_1on1' | 'pt_1on2' | 'pt_group' | 'bundle'
export const BOX_KEYS: BoxKey[] = ['eco', 'member', 'pt_1on1', 'pt_1on2', 'pt_group', 'bundle', 'resident']
export const BOX_TITLE: Record<BoxKey, string> = { resident: 'Gói Cư dân', eco: 'Gói Eco', member: 'Gói Member', pt_1on1: 'PT 1:1', pt_1on2: 'PT 1:2', pt_group: 'PT nhóm', bundle: 'Member đi kèm PT' }
export const boxCategory = (k: BoxKey): PackageCategory => (k === 'pt_1on1' || k === 'pt_1on2' || k === 'pt_group' ? k : 'member')

export const memberKind = (name: string): 'resident' | 'eco' | 'member' => {
  const n = name.toLowerCase()
  if (n.includes('cư dân')) return 'resident'
  if (n.includes('eco')) return 'eco'
  return 'member'
}

export const packageBox = (p: Pick<Pkg, 'name' | 'category' | 'display_group' | 'bundle_only' | 'price'>): BoxKey => {
  if ((p.category ?? 'member') === 'member') {
    if (p.bundle_only || p.display_group === 'pt_group' || (/\bpt\b/i.test(p.name) && p.price === 0)) return 'bundle'
    return memberKind(p.name)
  }
  return p.category as BoxKey
}

export const sellBox = (p: Pick<Pkg, 'name' | 'category' | 'display_group' | 'bundle_only' | 'price'>): BoxKey => (p.display_group === 'pt_group' && !p.bundle_only ? 'pt_group' : packageBox(p))

export function boxPackages(rows: Pkg[], showInactive: boolean, q = ''): Record<BoxKey, Pkg[]> {
  const k = q.trim()
  const match = makeMatcher(k)
  const out = { resident: [], eco: [], member: [], pt_1on1: [], pt_1on2: [], pt_group: [], bundle: [] } as Record<BoxKey, Pkg[]>
  rows.forEach((p) => {
    if (!showInactive && !p.active) return
    if (k && !match([p.name])) return
    out[packageBox(p)].push(p)
  })
  return out
}

export function termText(p: Pkg): string {
  if (p.type === 'session') return `${p.sessions ?? 0} buổi${p.duration_days ? ` / ${p.duration_days} ngày` : ''}`
  const d = p.duration_days ?? 0
  return d >= 30 && d % 30 === 0 && p.type === 'month' ? `${d / 30} tháng` : `${d} ngày`
}

export const bundleText = (b: { name: string }) => b.name

export interface PkgForm {
  name: string
  category: PackageCategory
  type: Pkg['type']
  duration_days: number | null
  sessions: number | null
  price: number
  vat_percent: number
  bundled_member_package_id: string
  bundle_only?: boolean
  display_group?: string
  gift?: string
  checkin_before?: string
}

export function changedFields(old: Pkg, f: PkgForm): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (f.name !== old.name) out.name = f.name
  if (f.category !== old.category) out.category = f.category
  if (f.type !== old.type) out.type = f.type
  if (f.duration_days !== old.duration_days) out.duration_days = f.duration_days
  if (f.sessions !== old.sessions) out.sessions = f.sessions
  if (f.price !== old.price) out.price = f.price
  if (f.vat_percent !== old.vat_percent) out.vat_percent = f.vat_percent
  if (f.category === 'member') {
    if ((f.bundle_only ?? false) !== (old.bundle_only ?? false)) out.bundle_only = f.bundle_only ?? false
    if ((f.display_group ?? '') !== (old.display_group ?? '')) out.display_group = f.display_group || null
    if ((f.checkin_before ?? '') !== (old.checkin_before ?? '')) out.checkin_before = f.checkin_before || null
  }
  if ((f.gift ?? '') !== (old.gift ?? '')) out.gift = f.gift || null
  if (f.category.startsWith('pt_') && f.bundled_member_package_id !== (old.bundled_member_package?.id ?? '')) out.bundled_member_package_id = f.bundled_member_package_id || null
  return out
}

const PKG_ERR: Record<string, string> = {
  PACKAGE_IN_USE: 'Gói đã có hợp đồng nên không sửa được. Hãy tạo phiên bản mới.',
  INVALID_BUNDLE: 'Gói member đi kèm không hợp lệ: phải là gói member đang bán của cùng chi nhánh.',
  BUNDLED_PACKAGE_INACTIVE: 'Gói member đi kèm đã bị vô hiệu hóa. Hãy gắn gói member khác cho gói PT này.',
  BUNDLE_ONLY: 'Gói này chỉ được tặng kèm gói PT, không bán riêng.',
  PACKAGE_INACTIVE: 'Gói đã bị vô hiệu hóa nên không bán được.',
}
export function packageError(e: unknown): string {
  const a = apiError(e)
  return PKG_ERR[a.code] ?? a.message
}
