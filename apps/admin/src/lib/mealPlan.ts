export type MealGender = 'female' | 'male'
export type MealHabit = 'eat_out' | 'cook' | 'mixed'
export type MealBodyType = 'I' | 'O' | 'V'
export type MealGoal = 'lose' | 'maintain' | 'gain'
export type MealActivity = 'sedentary' | 'light' | 'moderate' | 'heavy'

export interface MealInputs {
  gender: MealGender
  age: number
  height: number
  weight: number
  habit: MealHabit
  allergies: string
  body_type: MealBodyType
  goal: MealGoal
  activity: MealActivity
}

export interface MealMacro { g: number; kcal: number; pct: number }
export interface MealResult {
  bmi: number
  bmi_label: string
  rmr: number
  activity_factor: number
  tdee: number
  target_low: number
  target_high: number
  weekly_kg: number
  protein: MealMacro
  fat: MealMacro
  carb: MealMacro
  meat_g: [number, number]
  oil_tbsp: number
  rice_bowls: number
  water_ml: number
  fiber_g: [number, number]
  meals: { name: string; kcal: number; protein: number; carb: number; fat: number }[]
  proteins: string[]
  avoid: string[]
  strategy: { title: string; items: string[] }[]
  notes: string[]
}

export const HABIT_LABEL: Record<MealHabit, string> = { eat_out: 'Thường ăn ngoài', cook: 'Chủ động chế biến', mixed: 'Kết hợp' }
export const GOAL_LABEL: Record<MealGoal, string> = { lose: 'Giảm mỡ, giữ cơ', maintain: 'Duy trì thể trạng', gain: 'Tăng cơ' }
export const ACTIVITY_LABEL: Record<MealActivity, string> = { sedentary: 'Ngồi nhiều', light: 'Nhẹ', moderate: 'Vừa', heavy: 'Nặng' }
export const FACTOR: Record<MealActivity, number> = { sedentary: 1.45, light: 1.6, moderate: 1.7, heavy: 1.88 }

const BODY_RATIO: Record<MealBodyType, [number, number, number]> = { I: [0.25, 0.2, 0.55], V: [0.3, 0.3, 0.4], O: [0.35, 0.4, 0.25] }
const RANGE: Record<MealGoal, [number, number]> = { lose: [0.75, 0.78], maintain: [0.97, 1.03], gain: [1.08, 1.12] }
const SPLIT: [string, number][] = [['Bữa sáng', 0.25], ['Bữa trưa', 0.35], ['Bữa tối', 0.3], ['Bữa phụ', 0.1]]

const PROTEIN_SOURCES: { name: string; keys: string[] }[] = [
  { name: 'Ức gà (20 g đạm/100 g)', keys: ['gà'] },
  { name: 'Thịt bò nạc (26 g đạm/100 g)', keys: ['bò'] },
  { name: 'Thăn heo nạc', keys: ['heo', 'lợn'] },
  { name: 'Cá hồi, cá nạc (19.8 g đạm/100 g)', keys: ['cá'] },
  { name: 'Tôm', keys: ['tôm', 'hải sản', 'giáp xác'] },
  { name: 'Trứng (14.8 g đạm/100 g)', keys: ['trứng'] },
  { name: 'Đậu hũ, đậu phụ', keys: ['đậu'] },
]

const r5 = (n: number) => Math.round(n / 5) * 5
const f50 = (n: number) => Math.floor(n / 50) * 50
const r1 = (n: number) => Math.round(n * 10) / 10

export const bmiOf = (weight: number, heightCm: number) => r1(weight / ((heightCm / 100) ** 2))
export const bmiLabel = (b: number) => (b < 18.5 ? 'Thiếu cân' : b < 25 ? 'Bình thường' : b < 30 ? 'Thừa cân' : b < 35 ? 'Béo phì độ 1' : b < 40 ? 'Béo phì độ 2' : 'Béo phì độ 3')

export function validInputs(i: Partial<MealInputs>): i is MealInputs {
  return !!i.gender && !!i.habit && !!i.goal && !!i.activity && !!i.body_type
    && typeof i.age === 'number' && i.age >= 10 && i.age <= 90
    && typeof i.height === 'number' && i.height >= 100 && i.height <= 250
    && typeof i.weight === 'number' && i.weight >= 20 && i.weight <= 300
}

export function allergyList(text: string) {
  return text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
}

export function calcMealPlan(i: MealInputs): MealResult {
  const bmi = bmiOf(i.weight, i.height)
  const rmr = Math.floor(10 * i.weight + 6.25 * i.height - 5 * i.age + (i.gender === 'male' ? 5 : -161))
  const factor = FACTOR[i.activity]
  const tdee = Math.round(rmr * factor)

  const [lo, hi] = RANGE[i.goal]
  let low = f50(tdee * lo)
  let high = f50(tdee * hi)
  if (i.goal === 'lose') low = Math.max(low, Math.ceil(rmr / 50) * 50)
  if (high <= low) high = low + 50
  const mid = (low + high) / 2

  const [rp, rf, rc] = BODY_RATIO[i.body_type]
  const p = r5((mid * rp) / 4)
  const f = r5((mid * rf) / 9)
  const c = r5((mid * rc) / 4)
  const total = 4 * p + 9 * f + 4 * c
  const macro = (g: number, per: number): MealMacro => ({ g, kcal: g * per, pct: Math.round(((g * per) / total) * 100) })

  const meat: [number, number] = [Math.round(p / 0.26 / 10) * 10, Math.round(p / 0.23 / 10) * 10]
  const oil = Math.max(0, Math.round((f - 20) / 12.5))
  const rice = Math.round(((c / 0.28) / 170) * 2) / 2

  const blocked = allergyList(i.allergies).map((a) => a.toLowerCase())
  const proteins = PROTEIN_SOURCES.filter((s) => !blocked.some((b) => s.keys.some((k) => b.includes(k) || k.includes(b)))).map((s) => s.name)

  const out = i.habit !== 'cook'
  const home = i.habit !== 'eat_out'
  const strategy: MealResult['strategy'] = []
  if (out) {
    strategy.push({
      title: 'Nguyên Tắc Đĩa Ăn Bàn Tiệc (Rule 2:1:1)',
      items: [
        '1/2 Đĩa là Rau xanh: Luộc, hấp hoặc salad không sốt béo. Ăn rau ĐẦU TIÊN để tạo lớp đệm chất xơ.',
        '1/4 Đĩa là Protein nạc: Chọn thịt nướng/luộc/hấp, loại bỏ da, mỡ động vật.',
        '1/4 Đĩa là Tinh bột: Ưu tiên cơm trắng, khoai, bún. Không ăn bánh kẹo/món chiên.',
      ],
    })
    strategy.push({
      title: 'Tối Ưu Món Ăn Ngoài Phổ Biến',
      items: [
        'Phở / Bún / Hủ tiếu: Gọi thịt tái/nạc, xin thêm 1 đĩa rau/giá luộc. Chỉ húp 2-3 muỗng nước dùng (tránh béo & muối).',
        'Cơm Tấm / Cơm Văn Phòng: Chọn sườn nướng/gà luộc/cá kho. Nhắc quán KHÔNG rưới mỡ hành/sốt béo. Ăn 2/3 chén cơm.',
        'Lẩu / Nướng: Ưu tiên nhúng tôm, mực, bò nạc, nấm, rau. Né món chiên xào sốt bơ tỏi.',
      ],
    })
  }
  if (home) {
    strategy.push({
      title: 'Khi tự chế biến',
      items: [
        'Ưu tiên luộc, hấp, áp chảo, nướng. Đong dầu bằng muỗng, không đổ trực tiếp từ chai.',
        `Cân đạm và tinh bột sống hoặc chín theo bảng quy đổi bên trên, chuẩn bị sẵn cho 2-3 bữa để không phải ăn tạm.`,
        'Mỗi bữa có đủ 3 phần: đạm nạc, rau xanh, tinh bột phức hợp (gạo lức, khoai lang, yến mạch).',
      ],
    })
  }

  const notes: string[] = []
  if (out) notes.push('Kiểm soát chất béo ẩn: món ăn ngoài thường dùng dầu mỡ tái sử dụng. Dặn quán "ít dầu mỡ, không rưới mỡ hành".')
  notes.push('Mẹo nạp đạm trước khi đi ăn ngoài hoặc đi tiệc: ăn 1-2 quả trứng luộc hoặc 1 hộp sữa chua không đường khoảng 20 phút trước để đỡ thèm ăn.')
  notes.push(i.goal === 'gain'
    ? 'Tập kháng lực 4 buổi/tuần, ưu tiên bài compound. Ngủ đủ 7-8 tiếng để phục hồi cơ.'
    : 'Kết hợp 3 buổi kháng lực toàn thân (compound) và 2 buổi cardio nhịp tim Zone 2 (đi bộ dốc, đạp xe) để giữ cơ và đốt mỡ nội tạng.')
  if (i.goal === 'lose') notes.push(`Không ăn dưới mức RMR (${rmr} kcal/ngày) để tránh tụt chuyển hóa và mất cơ.`)

  const weekly = r1(Math.abs(((tdee - mid) * 7) / 7700))

  return {
    bmi,
    bmi_label: bmiLabel(bmi),
    rmr,
    activity_factor: factor,
    tdee,
    target_low: low,
    target_high: high,
    weekly_kg: weekly,
    protein: macro(p, 4),
    fat: macro(f, 9),
    carb: macro(c, 4),
    meat_g: meat,
    oil_tbsp: oil,
    rice_bowls: rice,
    water_ml: Math.round((i.weight * 35) / 50) * 50,
    fiber_g: [25, i.gender === 'male' ? 45 : 35],
    meals: SPLIT.map(([name, share]) => ({ name, kcal: Math.round((mid * share) / 10) * 10, protein: r5(p * share), carb: r5(c * share), fat: Math.round(f * share) })),
    proteins,
    avoid: allergyList(i.allergies),
    strategy,
    notes,
  }
}
