import { describe, expect, it } from 'vitest'
import { parseInbodyCsv, toIsoDate } from '../lib/inbodyImport'

describe('inbody csv import', () => {
  it('parses english headers with compact dates', () => {
    const csv = 'ID,Datetimes,Weight,Height,SMM,PBF\n0901234567,20261201093000,70.5,172,30.1,18.2\n12,20261201093000,1,1,1,1\n'
    const r = parseInbodyCsv(csv)
    expect(r.rows).toEqual([{ phone: '0901234567', measured_on: '2026-12-01', weight: 70.5, height: 172, muscle: 30.1, body_fat: 18.2 }])
    expect(r.skipped).toBe(1)
  })
  it('reports missing columns', () => {
    expect(parseInbodyCsv('A,B\n1,2\n').missing.length).toBeGreaterThan(0)
  })
  it('converts dd/mm/yyyy', () => {
    expect(toIsoDate('05/12/2026 10:00')).toBe('2026-12-05')
  })
})
