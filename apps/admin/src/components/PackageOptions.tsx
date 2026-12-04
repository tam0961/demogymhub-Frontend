import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { fmtMoney } from '../lib/format'
import { BOX_KEYS, BOX_TITLE, sellBox, type BoxKey } from '../lib/packages'
import type { ListResp, Pkg } from '../types'

export const pkgLabel = (p: Pick<Pkg, 'name' | 'price'>) => (p.price == null ? p.name : `${p.name} - ${fmtMoney(p.price)}`)

export function PackageOptions({ pkgs, skip = ['bundle'] }: { pkgs: Pkg[]; skip?: BoxKey[] }) {
  return (
    <>
      {BOX_KEYS.filter((k) => !skip.includes(k)).map((k) => {
        const list = pkgs.filter((p) => sellBox(p) === k)
        return list.length ? <optgroup key={k} label={BOX_TITLE[k]}>{list.map((p) => <option key={p.id} value={p.id}>{pkgLabel(p)}</option>)}</optgroup> : null
      })}
    </>
  )
}

export function PackageNameOptions({ names, branchId }: { names: string[]; branchId?: string | null }) {
  const [pkgs, setPkgs] = useState<Pkg[]>([])
  useEffect(() => {
    let alive = true
    api.get<ListResp<Pkg>>('/packages', { params: { branch_id: branchId ?? undefined, limit: 200 } }).then((r) => { if (alive) setPkgs(r.data.data) }).catch(() => {})
    return () => { alive = false }
  }, [branchId])
  const used = new Set(names)
  const byName = new Map<string, Pkg>()
  pkgs.forEach((p) => { if (used.has(p.name) && !byName.has(p.name)) byName.set(p.name, p) })
  const known = [...byName.values()]
  const rest = names.filter((n) => !byName.has(n))
  return (
    <>
      {BOX_KEYS.map((k) => {
        const list = known.filter((p) => sellBox(p) === k)
        return list.length ? <optgroup key={k} label={BOX_TITLE[k]}>{list.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}</optgroup> : null
      })}
      {rest.map((n) => <option key={n} value={n}>{n}</option>)}
    </>
  )
}
