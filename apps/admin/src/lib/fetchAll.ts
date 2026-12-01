import { api } from './api'
import type { ListResp } from '../types'

export async function fetchAll<T>(url: string, params: Record<string, unknown> = {}, maxPages = 20): Promise<T[]> {
  const get = (page: number) => api.get<ListResp<T>>(url, { params: { ...params, page, limit: 100 } }).then((r) => r.data)
  const first = await get(1)
  const pages = Math.min(maxPages, Math.ceil(first.meta.total / 100))
  if (first.data.length === 0 || pages <= 1) return first.data
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => get(i + 2)))
  return first.data.concat(...rest.map((r) => r.data))
}
