export type Paper = 'a4' | 'a5' | 'k80' | 'k58'
export interface PrinterSettings { paper: Paper; margin: number; printer_name: string; auto_print: boolean }

export const PAPERS: { value: Paper; label: string; page: string; width: string; font: number }[] = [
  { value: 'a4', label: 'A4', page: 'A4', width: '', font: 14 },
  { value: 'a5', label: 'A5', page: 'A5', width: '', font: 13 },
  { value: 'k80', label: 'Khổ 80mm (máy in bill)', page: '80mm auto', width: '72mm', font: 12 },
  { value: 'k58', label: 'Khổ 58mm (máy in bill nhỏ)', page: '58mm auto', width: '50mm', font: 11 },
]

const KEY = 'gymhub.printer'
export const DEFAULT_PRINTER: PrinterSettings = { paper: 'a4', margin: 10, printer_name: '', auto_print: false }

export function loadPrinter(): PrinterSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PrinterSettings>
    return { ...DEFAULT_PRINTER, ...v, paper: PAPERS.some((p) => p.value === v.paper) ? (v.paper as Paper) : 'a4' }
  } catch {
    return DEFAULT_PRINTER
  }
}
export const savePrinter = (s: PrinterSettings) => localStorage.setItem(KEY, JSON.stringify(s))

export function paperCss(s: PrinterSettings): string {
  const p = PAPERS.find((x) => x.value === s.paper) ?? PAPERS[0]
  const m = Math.min(30, Math.max(0, Number(s.margin) || 0))
  const narrow = p.width ? `html,body{width:${p.width}}main{max-width:none;margin:0;padding:0}h1{font-size:${p.font + 3}px}` : ''
  return `@page{size:${p.page};margin:${m}mm}body{font-size:${p.font}px}${narrow}`
}
