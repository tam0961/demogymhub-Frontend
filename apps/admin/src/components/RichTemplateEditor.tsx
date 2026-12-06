import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Image from '@tiptap/extension-image'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'

const FontSize = TextStyle.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      fontSize: {
        default: null,
        parseHTML: (el: HTMLElement) => el.style.fontSize || null,
        renderHTML: (a: { fontSize?: string | null }) => (a.fontSize ? { style: `font-size:${a.fontSize}` } : {}),
      },
    }
  },
})

const px = (v: string | null | undefined) => (v ? parseInt(v, 10) || 0 : 0)
const SizedImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => el.style.width || el.getAttribute('width'),
        renderHTML: (a: { width?: string | null }) => (a.width ? { style: `width:${a.width}` } : {}),
      },
      dx: {
        default: 0,
        parseHTML: (el: HTMLElement) => px(el.style.left),
        renderHTML: (a: { dx?: number }) => (a.dx ? { style: `position:relative;z-index:5;left:${a.dx}px` } : {}),
      },
      dy: {
        default: 0,
        parseHTML: (el: HTMLElement) => px(el.style.top),
        renderHTML: (a: { dy?: number }) => (a.dy ? { style: `position:relative;z-index:5;top:${a.dy}px` } : {}),
      },
      overlap: {
        default: false,
        parseHTML: (el: HTMLElement) => el.style.marginRight.startsWith('-'),
        renderHTML: (a: { overlap?: boolean; width?: string | null }) => (a.overlap ? { style: `position:relative;z-index:2;mix-blend-mode:multiply;margin-right:-${px(a.width) || 150}px` } : {}),
      },
    }
  },
})

const FONTS = ['Be Vietnam Pro', 'Times New Roman', 'Arial', 'Tahoma', 'Courier New']
const SIZES = ['10px', '12px', '13px', '14px', '16px', '18px', '20px', '24px']

function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new window.Image()
    img.onload = () => {
      const max = 900
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Không đọc được ảnh')) }
    img.src = url
  })
}

function Btn({ on, active, label, title, disabled }: { on: () => void; active?: boolean; label: string; title: string; disabled?: boolean }) {
  return (
    <button type="button" className={`btn btn-sm${active ? ' btn-primary' : ''}`} title={title} aria-label={title} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={on}>
      {label}
    </button>
  )
}

function Toolbar({ editor, code, toggleCode }: { editor: Editor; code: boolean; toggleCode: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const c = () => editor.chain().focus()
  const pickImage = async (f: File | undefined) => {
    if (!f) return
    try { c().setImage({ src: await shrinkImage(f) }).run() } catch { /* ignore unreadable image */ }
  }
  const img = editor.isActive('image')
  const resize = (delta: number) => {
    const cur = parseInt(String(editor.getAttributes('image').width ?? '').replace('px', ''), 10) || 150
    c().updateAttributes('image', { width: `${Math.max(30, cur + delta)}px` }).run()
  }
  const nudge = (k: 'dx' | 'dy', d: number) => c().updateAttributes('image', { [k]: (Number(editor.getAttributes('image')[k]) || 0) + d }).run()
  return (
    <div className="rte-bar" role="toolbar" aria-label="Công cụ soạn mẫu in">
      <Btn on={toggleCode} active={code} label="Mã HTML" title="Sửa mã HTML" />
      <span className="rte-sep" />
      <Btn on={() => c().undo().run()} label="Hoàn tác" title="Hoàn tác" disabled={code} />
      <Btn on={() => c().redo().run()} label="Làm lại" title="Làm lại" disabled={code} />
      <span className="rte-sep" />
      <Btn on={() => c().toggleBold().run()} active={editor.isActive('bold')} label="B" title="In đậm" disabled={code} />
      <Btn on={() => c().toggleItalic().run()} active={editor.isActive('italic')} label="I" title="In nghiêng" disabled={code} />
      <Btn on={() => c().toggleUnderline().run()} active={editor.isActive('underline')} label="U" title="Gạch chân" disabled={code} />
      <Btn on={() => c().toggleStrike().run()} active={editor.isActive('strike')} label="S" title="Gạch ngang" disabled={code} />
      <span className="rte-sep" />
      <Btn on={() => c().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} label="Trái" title="Căn trái" disabled={code} />
      <Btn on={() => c().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} label="Giữa" title="Căn giữa" disabled={code} />
      <Btn on={() => c().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} label="Phải" title="Căn phải" disabled={code} />
      <Btn on={() => c().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })} label="Đều" title="Căn đều hai bên" disabled={code} />
      <span className="rte-sep" />
      <Btn on={() => c().toggleBulletList().run()} active={editor.isActive('bulletList')} label="• Danh sách" title="Danh sách chấm" disabled={code} />
      <Btn on={() => c().toggleOrderedList().run()} active={editor.isActive('orderedList')} label="1. Danh sách" title="Danh sách số" disabled={code} />
      <Btn on={() => c().toggleBlockquote().run()} active={editor.isActive('blockquote')} label="Trích dẫn" title="Trích dẫn" disabled={code} />
      <span className="rte-sep" />
      <Btn on={() => file.current?.click()} label="Ảnh" title="Chèn ảnh (logo, mộc, chữ ký)" disabled={code} />
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = '' }} />
      {img && (
        <>
          <label className="rte-width" title="Chiều rộng ảnh, chiều cao tự theo tỉ lệ" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}>Rộng
            <input type="number" min={30} max={900} step={10} aria-label="Chiều rộng ảnh (px)" style={{ width: 64 }} className="input" value={parseInt(String(editor.getAttributes('image').width ?? ''), 10) || ''} onChange={(e) => { const v = Number(e.target.value); if (v >= 30) c().updateAttributes('image', { width: `${Math.min(900, v)}px` }).run() }} />
          </label>
          <Btn on={() => resize(-20)} label="Ảnh −" title="Thu nhỏ ảnh (giữ tỉ lệ). Hoặc kéo góc dưới phải của ảnh" />
          <Btn on={() => resize(20)} label="Ảnh +" title="Phóng to ảnh" />
          <Btn on={() => nudge('dx', -5)} label="←" title="Dịch ảnh sang trái" />
          <Btn on={() => nudge('dx', 5)} label="→" title="Dịch ảnh sang phải" />
          <Btn on={() => nudge('dy', -5)} label="↑" title="Dịch ảnh lên" />
          <Btn on={() => nudge('dy', 5)} label="↓" title="Dịch ảnh xuống" />
          <Btn on={() => c().updateAttributes('image', { overlap: !editor.getAttributes('image').overlap }).run()} active={!!editor.getAttributes('image').overlap} label="Chồng lên" title="Ảnh kế tiếp chồng lên ảnh này" />
        </>
      )}
      <Btn on={() => c().insertTable({ rows: 2, cols: 2, withHeaderRow: false }).run()} label="Bảng" title="Chèn bảng" disabled={code} />
      {editor.isActive('table') && (
        <>
          <Btn on={() => c().addRowAfter().run()} label="+ Hàng" title="Thêm hàng" />
          <Btn on={() => c().addColumnAfter().run()} label="+ Cột" title="Thêm cột" />
          <Btn on={() => c().deleteRow().run()} label="- Hàng" title="Xóa hàng" />
          <Btn on={() => c().deleteColumn().run()} label="- Cột" title="Xóa cột" />
          <Btn on={() => c().deleteTable().run()} label="Xóa bảng" title="Xóa bảng" />
        </>
      )}
      <span className="rte-sep" />
      <select aria-label="Định dạng" className="input rte-sel" disabled={code} value={editor.isActive('heading', { level: 1 }) ? '1' : editor.isActive('heading', { level: 2 }) ? '2' : editor.isActive('heading', { level: 3 }) ? '3' : '0'}
        onChange={(e) => { const v = Number(e.target.value); if (v === 0) c().setParagraph().run(); else c().toggleHeading({ level: v as 1 | 2 | 3 }).run() }}>
        <option value="0">Đoạn văn</option><option value="1">Tiêu đề 1</option><option value="2">Tiêu đề 2</option><option value="3">Tiêu đề 3</option>
      </select>
      <select aria-label="Phông chữ" className="input rte-sel" disabled={code} defaultValue="" onChange={(e) => { if (e.target.value) c().setFontFamily(e.target.value).run(); else c().unsetFontFamily().run() }}>
        <option value="">Phông</option>{FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
      <select aria-label="Cỡ chữ" className="input rte-sel" disabled={code} defaultValue="" onChange={(e) => { const v = e.target.value; c().setMark('textStyle', { fontSize: v || null }).run() }}>
        <option value="">Cỡ chữ</option>{SIZES.map((s) => <option key={s} value={s}>{s.replace('px', '')}</option>)}
      </select>
      <label className="rte-color" title="Màu chữ">A<input type="color" aria-label="Màu chữ" disabled={code} onChange={(e) => c().setColor(e.target.value).run()} /></label>
      <label className="rte-color" title="Màu nền chữ">Nền<input type="color" aria-label="Màu nền chữ" defaultValue="#ffff00" disabled={code} onChange={(e) => c().setHighlight({ color: e.target.value }).run()} /></label>
    </div>
  )
}

export default function RichTemplateEditor({ value, onChange, insertRef }: { value: string; onChange: (html: string) => void; insertRef?: React.MutableRefObject<((t: string) => void) | null> }) {
  const [code, setCode] = useState(false)
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      SizedImage.configure({ allowBase64: true, inline: true }),
      Table.configure({ resizable: false }),
      TableRow, TableHeader, TableCell,
      FontSize, Color, FontFamily,
      Highlight.configure({ multicolor: true }),
    ],
    content: value,
    onUpdate: ({ editor: ed }) => onChange(ed.getHTML()),
  })

  useEffect(() => {
    if (editor && !code && value !== editor.getHTML()) editor.commands.setContent(value, false)
  }, [value, editor, code])

  useEffect(() => {
    if (!insertRef) return
    insertRef.current = (t: string) => { if (!code) editor?.chain().focus().insertContent(t).run() }
    return () => { insertRef.current = null }
  }, [insertRef, editor, code])

  useEffect(() => {
    if (!editor) return
    const dom = editor.view.dom as HTMLElement
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName !== 'IMG') return
      const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY })
      const pos = hit?.inside ?? -1
      const node = pos >= 0 ? editor.state.doc.nodeAt(pos) : null
      if (!node || node.type.name !== 'image') return
      e.preventDefault()
      editor.chain().setNodeSelection(pos).run()
      const rect = t.getBoundingClientRect()
      if (e.clientX > rect.right - 18 && e.clientY > rect.bottom - 18) {
        const w0 = rect.width
        const grow = (ev: PointerEvent) => {
          const cur = editor.state.doc.nodeAt(pos)
          if (!cur || cur.type.name !== 'image') return
          const width = `${Math.max(30, Math.round(w0 + ev.clientX - e.clientX))}px`
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, width }))
        }
        const stop = () => {
          document.removeEventListener('pointermove', grow)
          document.removeEventListener('pointerup', stop)
        }
        document.addEventListener('pointermove', grow)
        document.addEventListener('pointerup', stop)
        return
      }
      const start = { x: e.clientX, y: e.clientY, dx: Number(node.attrs.dx) || 0, dy: Number(node.attrs.dy) || 0 }
      const move = (ev: PointerEvent) => {
        const cur = editor.state.doc.nodeAt(pos)
        if (!cur || cur.type.name !== 'image') return
        const dx = start.dx + Math.round(ev.clientX - start.x)
        const dy = start.dy + Math.round(ev.clientY - start.y)
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, dx, dy }))
      }
      const up = () => {
        document.removeEventListener('pointermove', move)
        document.removeEventListener('pointerup', up)
      }
      document.addEventListener('pointermove', move)
      document.addEventListener('pointerup', up)
    }
    const hover = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName !== 'IMG') return
      const r = t.getBoundingClientRect()
      t.style.cursor = e.clientX > r.right - 18 && e.clientY > r.bottom - 18 ? 'nwse-resize' : 'move'
    }
    dom.addEventListener('mousemove', hover)
    const noNativeDrag = (e: DragEvent) => { if ((e.target as HTMLElement).tagName === 'IMG') e.preventDefault() }
    dom.addEventListener('pointerdown', onDown)
    dom.addEventListener('dragstart', noNativeDrag)
    return () => {
      dom.removeEventListener('pointerdown', onDown)
      dom.removeEventListener('dragstart', noNativeDrag)
      dom.removeEventListener('mousemove', hover)
    }
  }, [editor])

  if (!editor) return null
  return (
    <div className="rte">
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><filter id="img-ink" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="2.5" /></feComponentTransfer></filter></svg>
      <Toolbar editor={editor} code={code} toggleCode={() => setCode((v) => !v)} />
      {code
        ? <textarea className="input rte-code" aria-label="Mã HTML" rows={18} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
        : <EditorContent editor={editor} className="rte-area" />}
    </div>
  )
}
