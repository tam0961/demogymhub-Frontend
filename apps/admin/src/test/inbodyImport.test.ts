import { describe, expect, it } from 'vitest'
import { parseInbodyCsv, toIsoDate } from '../lib/inbodyImport'

describe('inbody csv import', () => {
  it('parses english headers with compact dates', () => {
    const csv = 'Mobile Number,Datetimes,Weight,Height,SMM,PBF\n0901234567,20261201093000,70.5,172,30.1,18.2\n12,20261201093000,1,1,1,1\n'
    const r = parseInbodyCsv(csv)
    expect(r.rows).toEqual([{ phone: '0901234567', measured_on: '2026-12-01', measured_at: '2026-12-01T09:30:00+07:00', weight: 70.5, height: 172, muscle: 30.1, body_fat: 18.2 }])
  })
  it('reads one measurement per file, uses ID as phone first, falls back to Mobile, rejects non-phone IDs', () => {
    const csv = [
      '"1. Name","2. ID","3. Height","7. Mobile Number","8. Phone Number","14. Test Date / Time","15. Weight","30. SMM (Skeletal Muscle Mass)","36. PBF (Percent Body Fat)","4. Date of Birth"',
      '"a","0122555","184","-","0901 234 567","20240404204854","98,4","46,7","17,5","1984..."',
      '"b","0122555","184","-","-","20240404204854","98,4","46,7","17,5","1984..."',
    ].join(String.fromCharCode(10))
    const r = parseInbodyCsv(csv)
    expect(r.rows).toEqual([{ phone: '0901234567', birth_year: 1984, measured_on: '2024-04-04', measured_at: '2024-04-04T20:48:54+07:00', weight: 98.4, height: 184, muscle: 46.7, body_fat: 17.5 }])
  })
  it('reads birth year from yyyy.mm.dd', () => {
    const csv = ['"7. Mobile Number","14. Test Date / Time","15. Weight","3. Height","30. SMM","36. PBF","4. Date of Birth"', '"0901234567","20231101091045","74,2","175","35,8","15,5","1998.05.30."'].join(String.fromCharCode(10))
    expect(parseInbodyCsv(csv).rows[0].birth_year).toBe(1998)
  })
  it('uses the ID column as phone when it holds one', () => {
    const head = '"2. ID","14. Test Date / Time","15. Weight","3. Height","30. SMM","36. PBF","4. Date of Birth"'
    const csv = (id: string) => [head, `"${id}","20231101091045","74,2","175","35,8","15,5","1998.05.30."`].join(String.fromCharCode(10))
    expect(parseInbodyCsv(csv('0919135770')).rows[0].phone).toBe('0919135770')
    expect(parseInbodyCsv(csv('231101-1')).rows).toEqual([])
  })
  it('reports missing columns', () => {
    expect(parseInbodyCsv('A,B\n1,2\n').missing.length).toBeGreaterThan(0)
  })
  it('converts dd/mm/yyyy', () => {
    expect(toIsoDate('05/12/2026 10:00')).toBe('2026-12-05')
  })
})
