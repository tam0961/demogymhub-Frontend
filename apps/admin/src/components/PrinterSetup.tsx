import { useState } from 'react'
import { Button, Field, Input, Panel, Select, useToast } from './ui'
import { PAPERS, loadPrinter, paperCss, savePrinter, type Paper, type PrinterSettings } from '../lib/printSettings'

const SAMPLE = 'PHIẾU THU\nMã phiếu: PT000001\nHội viên: Nguyễn Văn A\nGói: Gói 3 tháng\nSố tiền: 1.500.000 đ\nHình thức: Tiền mặt'

export default function PrinterSetup() {
  const onToast = useToast()
  const [s, setS] = useState<PrinterSettings>(loadPrinter)
  const set = (p: Partial<PrinterSettings>) => setS((x) => ({ ...x, ...p }))
  const save = () => { savePrinter({ ...s, margin: Math.min(30, Math.max(0, Number(s.margin) || 0)) }); onToast('Đã lưu thiết lập máy in trên máy tính này') }
  const test = () => {
    const w = window.open('', '_blank')
    if (!w) { onToast('Trình duyệt đang chặn cửa sổ mới, hãy cho phép rồi thử lại'); return }
    w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>In thử</title><style>body{font-family:Arial,sans-serif;margin:0}pre{white-space:pre-wrap;font:inherit}${paperCss(s)}</style></head><body><pre>${SAMPLE}</pre></body></html>`)
    w.document.close()
    w.focus()
    w.print()
  }
  return (
    <Panel title="Máy in hóa đơn, phiếu thu">
      <p className="cell-sub">
        Trình duyệt không tự chọn được máy in. Khi in, hộp thoại của Windows sẽ hỏi máy in; hãy chọn đúng máy và đặt nó làm máy in mặc định để lần sau không phải chọn lại. Phần dưới lưu khổ giấy và lề cho phiếu thu, áp dụng riêng cho máy tính đang dùng.
      </p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
        <Field label="Tên máy in (để ghi nhớ)" htmlFor="pr-name"><Input id="pr-name" value={s.printer_name} onChange={(e) => set({ printer_name: e.target.value })} placeholder="Xprinter XP-80" /></Field>
        <Field label="Khổ giấy phiếu thu" htmlFor="pr-paper">
          <Select id="pr-paper" value={s.paper} onChange={(e) => set({ paper: e.target.value as Paper })}>
            {PAPERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </Field>
        <Field label="Lề (mm)" htmlFor="pr-margin"><Input id="pr-margin" type="number" min={0} max={30} value={s.margin} onChange={(e) => set({ margin: Number(e.target.value) })} /></Field>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
        <input type="checkbox" checked={s.auto_print} onChange={(e) => set({ auto_print: e.target.checked })} />
        Tự mở hộp thoại in khi mở phiếu thu
      </label>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Button variant="primary" onClick={save}>Lưu thiết lập</Button>
        <Button onClick={test}>In thử</Button>
      </div>
    </Panel>
  )
}
