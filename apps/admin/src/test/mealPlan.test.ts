import { describe, expect, it } from 'vitest'
import { calcMealPlan, validInputs, type MealInputs } from '../lib/mealPlan'

const ha: MealInputs = { gender: 'female', age: 34, height: 155, weight: 74, habit: 'eat_out', allergies: '', body_type: 'V', goal: 'lose', activity: 'light' }

describe('meal plan calc', () => {
  it('follows the reference deck formulas for chi Ha', () => {
    const r = calcMealPlan(ha)
    expect(r.bmi).toBe(30.8)
    expect(r.bmi_label).toBe('Béo phì độ 1')
    expect(r.rmr).toBe(1377)
    expect(r.activity_factor).toBe(1.6)
    expect(r.tdee).toBe(2203)
    expect(r.target_low).toBeGreaterThanOrEqual(r.rmr)
    expect(r.target_high).toBeLessThan(r.tdee)
  })

  it('splits macros by the body type ratios of the deck', () => {
    const mid = (calcMealPlan(ha).target_low + calcMealPlan(ha).target_high) / 2
    for (const [t, rp, rf, rc] of [['I', 25, 20, 55], ['V', 30, 30, 40], ['O', 35, 40, 25]] as const) {
      const r = calcMealPlan({ ...ha, body_type: t })
      expect(Math.abs(r.protein.kcal - (mid * rp) / 100)).toBeLessThan(25)
      expect(Math.abs(r.fat.kcal - (mid * rf) / 100)).toBeLessThan(25)
      expect(Math.abs(r.carb.kcal - (mid * rc) / 100)).toBeLessThan(25)
    }
  })

  it('never targets below RMR when losing', () => {
    const r = calcMealPlan({ ...ha, weight: 50, age: 50, activity: 'sedentary' })
    expect(r.target_low).toBeGreaterThanOrEqual(r.rmr)
    expect(r.target_high).toBeGreaterThan(r.target_low)
  })

  it('uses body type ratios when set', () => {
    const r = calcMealPlan({ ...ha, body_type: 'O' })
    expect(r.protein.pct + r.fat.pct + r.carb.pct).toBeGreaterThanOrEqual(99)
    expect(r.fat.pct).toBeGreaterThan(r.carb.pct)
  })

  it('drops allergic protein sources', () => {
    const r = calcMealPlan({ ...ha, allergies: 'tôm, trứng' })
    expect(r.proteins.some((p) => p.startsWith('Tôm') || p.startsWith('Trứng'))).toBe(false)
    expect(r.avoid).toEqual(['tôm', 'trứng'])
  })

  it('cook habit skips eating-out strategy', () => {
    expect(calcMealPlan({ ...ha, habit: 'cook' }).strategy.map((s) => s.title)).toEqual(['Khi tự chế biến'])
  })

  it('validates inputs', () => {
    expect(validInputs(ha)).toBe(true)
    expect(validInputs({ ...ha, weight: 5 })).toBe(false)
    expect(validInputs({ ...ha, body_type: undefined })).toBe(false)
    expect(validInputs({})).toBe(false)
  })
})
