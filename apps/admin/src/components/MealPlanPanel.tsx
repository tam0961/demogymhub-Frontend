import { useMemo, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { fmtDate, fmtDateTime } from '../lib/format'
import type { InbodyRecord } from '../types'
import {
  ACTIVITY_LABEL, GOAL_LABEL, HABIT_LABEL, bmiOf, calcMealPlan, validInputs,
  type MealActivity, type MealBodyType, type MealGender, type MealGoal, type MealHabit, type MealInputs, type MealResult,
} from '../lib/mealPlan'
import { useToast } from './Toast'
import { Button, Segmented } from './ui'
import { Modal } from './Modal'
import './mealPlan.css'


const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((k) => <option key={k} value={k}>{m[k]}</option>)

const heightText = (h: number) => `${Math.floor(h / 100)}m${String(Math.round(h % 100)).padStart(2, '0')}`
const kcal = (n: number) => n.toLocaleString('en-US')
const withBold = (t: string) => {
  const k = t.indexOf(':')
  return k > 0 && k < 48 ? <><b>{t.slice(0, k + 1)}</b>{t.slice(k + 1)}</> : t
}

export interface StratEdit { editing: boolean; boxes: { title: string; text: string }[]; dirty: boolean; onToggle: () => void; onChange: (i: number, k: 'title' | 'text', v: string) => void; onReset: () => void; save?: { label: string; disabled: boolean; onClick: () => void }; onPrint?: () => void; onDownload?: () => void; onEmail?: () => void; emailing?: boolean }

export function MealSheet({ name, inputs: i, result: r, at, strat }: { name: string; inputs: MealInputs; result: MealResult; at?: string; strat?: StratEdit }) {
  const perKg = (g: number) => (g / i.weight).toFixed(2).replace(/0$/, '')
  const gap = r.tdee - r.target_high
  const gap2 = r.tdee - r.target_low
  const sources = r.proteins.filter((p) => !p.startsWith('Đậu')).map((p, n) => { const t = p.replace(/\s*\(.*\)$/, ''); return n === 0 ? t : t.charAt(0).toLowerCase() + t.slice(1) }).join(', ')
  const week = (n: number) => ((n * 7) / 7700).toFixed(1)
  const pct = (n: number) => Math.round((Math.abs(n) / r.tdee) * 100)
  const formula = `(10 × ${i.weight}) + (6.25 × ${i.height}) − (5 × ${i.age}) ${i.gender === 'male' ? '+ 5' : '− 161'}`
  return (
    <article className="mp-sheet mp-print" aria-label="Bảng thiết kế dinh dưỡng cá nhân hóa">
      <header className="mp-banner">
        <div className="mp-at">{fmtDateTime(at ?? new Date().toISOString())}</div>
        <h3>BẢNG THIẾT KẾ DINH DƯỠNG CÁ NHÂN HÓA</h3>
        <p>
          Dưới đây là Bảng Thiết Kế Dinh Dưỡng Cá Nhân Hóa Chuyên Nghiệp được xây dựng chuẩn khoa học dành riêng cho<br /><b>{name}</b> ({i.age} tuổi, {heightText(i.height)}, {i.weight}kg, {HABIT_LABEL[i.habit]}) với mục tiêu <b>{GOAL_LABEL[i.goal].toUpperCase()}</b>.
        </p>
      </header>

      <dl className="mp-kv">
        <div><dt>Học viên:</dt><dd>{name} ({i.gender === 'female' ? 'Nữ' : 'Nam'})</dd></div>
        <div><dt>Tuổi:</dt><dd>{i.age} tuổi</dd></div>
        <div><dt>Chiều cao:</dt><dd>{heightText(i.height)}</dd></div>
        <div><dt>Cân nặng:</dt><dd>{i.weight} kg</dd></div>
        <div><dt>BMI Hiện tại:</dt><dd>{r.bmi} ({r.bmi_label})</dd></div>
        <div><dt>Thói quen:</dt><dd>{HABIT_LABEL[i.habit]}</dd></div>
        <div><dt>Mục tiêu:</dt><dd>{GOAL_LABEL[i.goal]}</dd></div>
        <div><dt>Lộ trình:</dt><dd>Thói quen bền vững</dd></div>
      </dl>

      <h4 className="mp-h">1. TÍNH TOÁN NĂNG LƯỢNG KHOA HỌC (RMR &amp; TDEE)</h4>
      <div className="mp-scroll">
        <table className="mp-table mp-t1">
          <thead><tr><th>Chỉ số Năng lượng</th><th>Công thức &amp; Số liệu</th><th>Ý nghĩa Chuyên môn</th></tr></thead>
          <tbody>
            <tr><td><b>RMR (Chuyển hóa cơ bản)</b></td><td>{formula} = <b>{kcal(r.rmr)} kcal/ngày</b></td><td>Năng lượng tối thiểu sống sót. Tuyệt đối không ăn dưới ngưỡng này.</td></tr>
            <tr><td><b>TDEE (Tổng tiêu hao/ngày)</b></td><td>{kcal(r.rmr)} × {r.activity_factor} = <b>{kcal(r.tdee)} kcal/ngày</b></td><td>Năng lượng duy trì cân nặng với mức vận động {ACTIVITY_LABEL[i.activity].toLowerCase()}.</td></tr>
            {i.goal === 'lose' && <tr><td><b>Mức Thâm Hụt An Toàn</b></td><td>Thâm hụt {pct(gap)}% - {pct(gap2)}% (~{kcal(gap)} - {kcal(gap2)} kcal/ngày)</td><td>Giúp giảm {week(gap)} - {week(gap2)}kg mỡ thuần/tuần mà không suy nhược hay mất cơ.</td></tr>}
            {i.goal === 'gain' && <tr><td><b>Mức năng lượng dư</b></td><td>Dư khoảng {kcal(Math.abs(gap2))} - {kcal(Math.abs(gap))} kcal/ngày</td><td>Tăng cơ có kiểm soát, khoảng {r.weekly_kg} kg/tuần.</td></tr>}
            <tr><td><b>TARGET CALO NẠP VÀO</b></td><td><b className="mp-badge">{kcal(r.target_low)} - {kcal(r.target_high)} kcal / ngày</b></td><td>{i.goal === 'lose' ? 'Cột mốc calo lý tưởng để giảm mỡ bụng, bảo toàn cơ nạc & sức bền.' : i.goal === 'gain' ? 'Cột mốc calo để tăng cơ mà hạn chế tăng mỡ.' : 'Cột mốc calo để giữ cân nặng và thể trạng hiện tại.'}</td></tr>
          </tbody>
        </table>
      </div>

      <h4 className="mp-h">2. PHÂN BỔ MACRO &amp; QUY ĐỔI THỰC PHẨM CHUẨN</h4>
      <div className="mp-scroll">
        <table className="mp-table mp-t2">
          <thead><tr><th>Dưỡng chất (Macro)</th><th>Tỷ lệ &amp; Khối lượng</th><th>Calo tương ứng</th><th>Quy đổi thực phẩm thực tế / ngày</th></tr></thead>
          <tbody>
            <tr>
              <td><b>Protein (Đạm)</b><div className="mp-sub">Giữ cơ, tăng no</div></td>
              <td><b>{r.protein.g}g Protein</b><div className="mp-sub">({perKg(r.protein.g)}g / kg cân nặng)</div></td>
              <td>{r.protein.kcal} kcal<div className="mp-sub">(~{r.protein.pct}%)</div></td>
              <td>~ <b>{r.meat_g[0]}g - {r.meat_g[1]}g</b> thực phẩm giàu đạm tươi ({sources}).</td>
            </tr>
            <tr>
              <td><b>Fat (Chất béo)</b><div className="mp-sub">Cân bằng Hormone</div></td>
              <td><b>{r.fat.g}g Fat</b><div className="mp-sub">({perKg(r.fat.g)}g / kg cân nặng)</div></td>
              <td>{r.fat.kcal} kcal<div className="mp-sub">(~{r.fat.pct}%)</div></td>
              <td>~ 20g fat tự nhiên trong thịt{r.oil_tbsp > 0 ? <> + <b>{r.oil_tbsp} muỗng canh ({r.oil_tbsp * 12.5}g)</b> dầu ăn/dầu olive/bơ/chất béo khi ăn ngoài</> : ''}.</td>
            </tr>
            <tr>
              <td><b>Carb (Tinh bột)</b><div className="mp-sub">Tạo sức bền</div></td>
              <td><b>{r.carb.g}g Carb</b><div className="mp-sub">(Carb phức hợp ưu tiên)</div></td>
              <td>{r.carb.kcal} kcal<div className="mp-sub">(~{r.carb.pct}%)</div></td>
              <td>~ <b>{r.rice_bowls} chén cơm trắng/lứt</b> (mỗi chén ~170g cơm chín) HOẶC quy đổi sang khoai lang/yến mạch.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h4 className="mp-h">{i.habit === 'cook' ? '3. CHIẾN LƯỢC ĂN UỐNG LINH HOẠT (LIFESTYLE BLUEPRINT)' : '3. CHIẾN LƯỢC "ĂN NGOÀI LINH HOẠT" (LIFESTYLE BLUEPRINT)'}</h4>
      <div className="mp-cols">
        {strat?.editing ? strat.boxes.map((b, n) => (
          <section key={n} className="mp-box mp-box-edit">
            <h5>{b.title}</h5>
            <textarea aria-label={`Nội dung khung ${n + 1}, mỗi dòng là một ý`} rows={6} value={b.text} onChange={(e) => strat.onChange(n, 'text', e.target.value)} />
          </section>
        )) : r.strategy.map((s) => (
          <section key={s.title} className="mp-box">
            <h5>{s.title}</h5>
            <ul>{s.items.map((t) => <li key={t}>{withBold(t)}</li>)}</ul>
          </section>
        ))}
      </div>
      {strat && (
        <div className="mp-noprint mp-edit-bar">
          <Button small onClick={strat.onToggle}>{strat.editing ? 'Xong' : 'Sửa'}</Button>
          {strat.onPrint && <Button small onClick={strat.onPrint}>In / PDF</Button>}
          {strat.onDownload && <Button small onClick={strat.onDownload}>Tải xuống</Button>}
          {strat.onEmail && <Button small disabled={strat.emailing} onClick={strat.onEmail}>{strat.emailing ? 'Đang gửi...' : 'Gửi mail'}</Button>}
          {strat.save && <Button small variant="primary" disabled={strat.save.disabled} onClick={strat.save.onClick}>{strat.save.label}</Button>}
          {strat.dirty && <Button small onClick={strat.onReset}>Khôi phục mặc định</Button>}
        </div>
      )}

      <img className="mp-mark" src="/logo.png" alt="TH Gym" />
    </article>
  )
}

async function renderSheetPdf(name: string, scale: number, quality: number) {
  const src = document.querySelector<HTMLElement>('.mp-sheet')
  if (!src) return null
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const root = document.documentElement
  const host = document.createElement('div')
  host.id = 'mp-print-root'
  host.style.cssText = 'display:block;position:fixed;left:-10000px;top:0;width:794px;padding:30px;box-sizing:border-box;background:#fff'
  const copy = src.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.mp-noprint').forEach((e) => e.remove())
  host.appendChild(copy)
  const prevZoom = root.style.zoom
  root.style.zoom = '1'
  document.body.appendChild(host)
  try {
    const canvas = await html2canvas(host, { scale, backgroundColor: '#ffffff' })
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    const pw = pdf.internal.pageSize.getWidth()
    const ph = pdf.internal.pageSize.getHeight()
    const k = Math.min(pw / canvas.width, ph / canvas.height)
    pdf.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', 0, 0, canvas.width * k, canvas.height * k)
    return { pdf, filename: `Meal-plan-${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-')}.pdf` }
  } finally {
    host.remove()
    root.style.zoom = prevZoom
  }
}

export async function downloadSheet(name: string) {
  const r = await renderSheetPdf(name, 2, 0.95)
  if (r) r.pdf.save(r.filename)
}

export async function emailSheet(base: string, name: string) {
  const r = await renderSheetPdf(name, 1.5, 0.75)
  if (!r) return
  const b64 = r.pdf.output('datauristring').split(',')[1] ?? ''
  if (b64.length > 1_000_000) throw new Error('File PDF quá lớn để gửi mail, hãy dùng Tải xuống')
  await api.post(`${base}/email`, { filename: r.filename, pdf_base64: b64 })
}

export function printSheet() {
  const src = document.querySelector('.mp-sheet')
  if (!src) return
  const host = document.createElement('div')
  host.id = 'mp-print-root'
  host.appendChild(src.cloneNode(true))
  document.body.appendChild(host)
  document.body.classList.add('mp-printing')
  const sheet = host.firstElementChild as HTMLElement
  const room = 1040
  if (sheet.scrollHeight > room) sheet.style.zoom = String(Math.max(0.5, room / sheet.scrollHeight))
  const done = () => {
    document.body.classList.remove('mp-printing')
    host.remove()
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
}


export interface MealPlan { id: string; inbody_id: string; inputs: MealInputs; result: MealResult; created_by_name: string | null; created_at: string }
export interface MealPrefill { gender: MealGender | null; age: number | null }

const NL = String.fromCharCode(10)
const EMPTY = { habit: 'eat_out', allergies: '', body_type: '', goal: 'lose', activity: 'light' }

export function MealPlanFormModal({ base, name, record, plan, prefill, onClose, onSaved }: { base: string; name: string; record: InbodyRecord; plan?: MealPlan; prefill: MealPrefill | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState(plan ? { habit: plan.inputs.habit, allergies: plan.inputs.allergies, body_type: plan.inputs.body_type as string, goal: plan.inputs.goal, activity: plan.inputs.activity } : EMPTY)
  const [openedAt] = useState(() => new Date().toISOString())
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [emailing, setEmailing] = useState(false)
  const toBoxes = (st: MealResult['strategy']) => st.map((x) => ({ title: x.title, text: x.items.join(NL) }))
  const [custom, setCustom] = useState<{ title: string; text: string }[] | null>(() => (plan && JSON.stringify(calcMealPlan(plan.inputs).strategy) !== JSON.stringify(plan.result.strategy) ? toBoxes(plan.result.strategy) : null))
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((c) => ({ ...c, [k]: e.target.value }))
  const inputs = useMemo<Partial<MealInputs>>(() => ({
    gender: prefill?.gender ?? undefined,
    age: prefill?.age ?? undefined,
    height: record.height,
    weight: record.weight,
    habit: f.habit as MealHabit,
    allergies: f.allergies.trim(),
    body_type: (f.body_type || undefined) as MealBodyType | undefined,
    goal: f.goal as MealGoal,
    activity: f.activity as MealActivity,
  }), [f, prefill, record])
  const ok = validInputs(inputs)
  const auto = useMemo(() => (ok ? calcMealPlan(inputs as MealInputs) : null), [ok, inputs])
  const boxes = custom ?? (auto ? toBoxes(auto.strategy) : [])
  const result = useMemo(() => (auto ? { ...auto, strategy: custom ? custom.map((b) => ({ title: b.title.trim(), items: b.text.split(NL).map((t) => t.trim()).filter(Boolean) })).filter((b) => b.title || b.items.length) : auto.strategy } : null), [auto, custom])
  const editBox = (i: number, k: 'title' | 'text', v: string) => setCustom(boxes.map((b, j) => (j === i ? { ...b, [k]: v } : b)))
  const missing = [!prefill?.gender && 'giới tính', prefill?.age == null && 'ngày sinh'].filter(Boolean) as string[]

  const save = async () => {
    if (!ok || !result) return
    setSaving(true)
    try {
      if (plan) await api.put(`${base}/${plan.id}`, { inputs, result })
      else await api.post(base, { inbody_id: record.id, inputs, result })
      toast(plan ? 'Đã cập nhật bảng dinh dưỡng' : 'Đã lưu bảng dinh dưỡng')
      onSaved()
    } catch (e) {
      toast(apiError(e).message, true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
    <Modal
      title={`${plan ? 'Sửa' : 'Tạo'} meal plan, InBody ngày ${fmtDate(record.measured_on)}`}
      onClose={onClose}
      size="xl" className="modal-wide"
      footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={!ok || saving} onClick={save}>{saving ? 'Đang lưu...' : 'Lưu'}</Button></>}
    >
      <div className="mp">
        {missing.length > 0 && <p className="mp-alert" role="alert">Hồ sơ khách thiếu {missing.join(' và ')}. Lễ tân cập nhật trong hồ sơ khách rồi tải lại trang.</p>}
        {!missing.length && !f.body_type && <p className="mp-hint">Chọn tạng người (I, O hoặc V) để xem bảng thiết kế.</p>}
        <div className="mp-form mp-3">
          <div className="mp-ro"><span>Chiều cao</span><b aria-label="Chiều cao, lấy từ InBody">{record.height} cm</b></div>
          <div className="mp-ro"><span>Cân nặng</span><b aria-label="Cân nặng, lấy từ InBody">{record.weight} kg</b></div>
          <div className="mp-ro"><span>BMI</span><b aria-label="BMI, tính từ InBody">{bmiOf(record.weight, record.height)}</b></div>
        </div>
        <div className="mp-form">
          <label>Thói quen ăn uống<select value={f.habit} onChange={set('habit')}>{opts(HABIT_LABEL)}</select></label>
          <label>Mục tiêu<select value={f.goal} onChange={set('goal')}>{opts(GOAL_LABEL)}</select></label>
          <label>Mức vận động<select value={f.activity} onChange={set('activity')}>{opts(ACTIVITY_LABEL)}</select></label>
          <div className="mp-seg"><span>Tạng người *</span><Segmented<string> fill ariaLabel="Tạng người" value={f.body_type} options={[{ value: 'I', label: 'I' }, { value: 'O', label: 'O' }, { value: 'V', label: 'V' }]} onChange={(v) => setF((c) => ({ ...c, body_type: v }))} /></div>
          <label className="full">Thực phẩm dị ứng (cách nhau bằng dấu phẩy)<input maxLength={300} placeholder="Ví dụ: tôm, trứng" value={f.allergies} onChange={set('allergies')} /></label>
        </div>
        {result ? <MealSheet name={name} inputs={inputs as MealInputs} result={result} at={plan?.created_at ?? openedAt} strat={{ editing, boxes, dirty: !!custom, onToggle: () => setEditing((v) => !v), onChange: editBox, onReset: () => { setCustom(null); setEditing(false) }, save: { label: saving ? 'Đang lưu...' : 'Lưu', disabled: !ok || saving, onClick: save }, onPrint: () => setAsking(true), onDownload: () => { setEditing(false); setTimeout(() => void downloadSheet(name).catch((e) => toast(e instanceof Error ? e.message : 'Không tải được PDF', true)), 0) }, emailing, onEmail: () => { setEditing(false); setEmailing(true); setTimeout(() => void emailSheet(base, name).then(() => toast('Đã gửi mail cho khách')).catch((e) => toast(apiError(e).message || 'Không gửi được mail', true)).finally(() => setEmailing(false)), 0) } }} /> : <div className="mp-empty"><b>Bảng xem trước</b><span>{missing.length ? 'Hồ sơ khách chưa đủ thông tin để lập bảng.' : 'Chọn tạng người (I, O hoặc V) để xem bảng thiết kế tại đây.'}</span></div>}
      </div>
    </Modal>
      {asking && (
        <Modal
          title="Trước khi in"
          onClose={() => setAsking(false)}
          footer={<><Button onClick={() => { setAsking(false); setEditing(true) }}>Sửa</Button><Button variant="primary" onClick={() => { setAsking(false); setEditing(false); setTimeout(printSheet, 0) }}>Không, in luôn</Button></>}
        >
          <p>Bạn có cần sửa gì nữa không?</p>
        </Modal>
      )}
    </>
  )
}

export function MealPlanViewModal({ name, plan, measuredOn, canEdit, onEdit, onClose }: { name: string; plan: MealPlan; measuredOn: string; canEdit: boolean; onEdit: () => void; onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Modal
        title={`Meal plan, InBody ngày ${fmtDate(measuredOn)}`}
        onClose={onClose}
        size="xl" className="modal-wide"
        footer={<Button onClick={onClose}>Đóng</Button>}
      >
        <div className="mp">
          <MealSheet name={name} inputs={plan.inputs} result={plan.result} at={plan.created_at} />
          <div className="mp-noprint mp-edit-bar">
            {canEdit && <Button small onClick={onEdit}>Sửa</Button>}
            <Button small onClick={() => void downloadSheet(name)}>Tải xuống</Button>
            <Button small variant="primary" onClick={() => (canEdit ? setAsking(true) : printSheet())}>In / PDF</Button>
          </div>
        </div>
      </Modal>
      {asking && (
        <Modal
          title="Trước khi in"
          onClose={() => setAsking(false)}
          footer={<><Button onClick={onEdit}>Sửa</Button><Button variant="primary" onClick={() => { setAsking(false); printSheet() }}>Không, in luôn</Button></>}
        >
          <p>Bạn có cần sửa gì nữa không?</p>
        </Modal>
      )}
    </>
  )
}
