import { useEffect, useRef, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Bold, Download, FilePlus2, FolderOpen, Italic, Save, WrapText } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useMenus, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import { download, pickFiles } from '../core/util'
import { IconBtn, SaveSheet, Seg } from './ui'

const FONTS: [string, string, string][] = [['system-ui,sans-serif', '系统字体', 'System'], ['"Songti SC","SimSun",Georgia,serif', '宋体', 'Serif'], ['"Kaiti SC","KaiTi",cursive', '楷体', 'Kaiti'], ['ui-monospace,Consolas,monospace', '等宽', 'Mono']]
interface F { font: string; size: number; bold: boolean; italic: boolean; align: 'left' | 'center' | 'right'; wrap: boolean }

export function TextEdit({ win, props }: AppProps) {
  const t = useT(), { os } = useCtx(), S = () => os.getState()
  const [id, setId] = useState<string | null>(props.node ?? null)
  const node = useOS((s) => (id ? s.nodes[id] : undefined))
  const [text, setText] = useState(() => (node ? node.content ?? '' : ''))
  const [f, setF] = useData<F>('textedit-format', { font: FONTS[0][0], size: 15, bold: false, italic: false, align: 'left', wrap: true })
  const [sheet, setSheet] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)
  const live = useRef({ id, text, dirty: false })
  live.current.id = id; live.current.text = text
  const doc = node && !fs.inTrash(S().nodes, node.id) ? node : undefined

  const load = (nid: string) => { const n = S().nodes[nid]; if (!n) return; setId(nid); setText(n.content ?? ''); live.current.dirty = false }
  useEffect(() => { if (props.node && props.nonce) load(props.node) }, [props.nonce])
  useEffect(() => { S().patch(win, { title: doc?.name ?? t('未命名', 'Untitled') }) }, [doc?.name, t])
  useEffect(() => { ta.current?.focus({ preventScroll: true }) }, [])
  // 已有文件自动保存
  const change = (v: string) => { setText(v); live.current.dirty = true }
  useEffect(() => { if (!live.current.dirty || !doc) return; const i = setTimeout(() => { if (S().nodes[doc.id]) os.setState({ nodes: fs.write(S().nodes, doc.id, text) }); live.current.dirty = false }, 400); return () => clearTimeout(i) }, [text, doc?.id])
  // 关闭窗口时保护未保存的内容
  useEffect(() => () => {
    const l = live.current
    if (!l.dirty || !l.text.trim()) return
    if (l.id && S().nodes[l.id]) os.setState({ nodes: fs.write(S().nodes, l.id, l.text) })
    else setTimeout(() => { const n = S().put(S().t('未命名.txt', 'Untitled.txt'), 'documents', { content: l.text }); if (n) S().notify('textedit', S().t('已自动存储', 'Saved automatically'), S().t(`未命名的文稿已存到“文稿”：${n.name}`, `Saved to Documents as ${n.name}`)) })
  }, [])

  const save = () => { if (doc) { os.setState({ nodes: fs.write(S().nodes, doc.id, text) }); live.current.dirty = false } else setSheet(true) }
  const saveAs = (name: string, dir: string) => { const n = S().put(name, dir, { content: text, mime: 'text/plain' }); if (n) { setId(n.id); live.current.dirty = false; setSheet(false) } }
  const fresh = () => { S().open('textedit', {}, true) }
  const imp = async () => { const [x] = await pickFiles('.txt,.md,.csv,.json,.log,.html,.css,.js,text/*', false); if (!x) return; const n = await S().importFile(x, 'documents'); if (n) (text || doc ? S().open('textedit', { node: n.id }, true) : load(n.id)) }
  const exp = () => download(new Blob([text], { type: 'text/plain;charset=utf-8' }), doc?.name ?? t('未命名.txt', 'Untitled.txt'))
  useWinKeys(win, (e) => { if (!(e.ctrlKey || e.metaKey) || e.altKey) return; if (e.code === 'KeyS') { e.preventDefault(); e.shiftKey ? setSheet(true) : save() } if (e.code === 'Equal') { e.preventDefault(); setF((p) => ({ ...p, size: Math.min(72, p.size + 1) })) } if (e.code === 'Minus') { e.preventDefault(); setF((p) => ({ ...p, size: Math.max(9, p.size - 1) })) } })
  useMenus(win, [{ label: 'file', items: () => [{ label: t('新建', 'New'), on: fresh }, { label: t('存储', 'Save'), key: 'Ctrl S', on: save }, { label: t('存储为…', 'Save As…'), on: () => setSheet(true) }, { sep: true }, { label: t('从真实电脑导入…', 'Import…'), on: imp }, { label: t('导出到真实电脑', 'Export'), on: exp }, { sep: true }] }])
  return (
    <>
      <div className="tbx">
        <IconBtn label={t('新建', 'New')} onClick={fresh}><FilePlus2 size={15} /></IconBtn><IconBtn label={t('存储', 'Save')} onClick={save}><Save size={15} /></IconBtn><IconBtn label={t('导入', 'Import')} onClick={imp}><FolderOpen size={15} /></IconBtn><IconBtn label={t('导出', 'Export')} onClick={exp}><Download size={15} /></IconBtn><i className="vr" />
        <select aria-label={t('字体', 'Font')} value={f.font} onChange={(e) => setF({ ...f, font: e.target.value })}>{FONTS.map(([v, z, e]) => <option key={v} value={v}>{t(z, e)}</option>)}</select>
        <input type="number" aria-label={t('字号', 'Size')} min={9} max={72} value={f.size} onChange={(e) => setF({ ...f, size: Math.max(9, Math.min(72, +e.target.value || 15)) })} />
        <IconBtn label={t('粗体', 'Bold')} on={f.bold} onClick={() => setF({ ...f, bold: !f.bold })}><Bold size={15} /></IconBtn><IconBtn label={t('斜体', 'Italic')} on={f.italic} onClick={() => setF({ ...f, italic: !f.italic })}><Italic size={15} /></IconBtn>
        <Seg v={f.align} on={(align) => setF({ ...f, align })} items={[['left', <AlignLeft size={14} key="l" />, t('左对齐', 'Left')], ['center', <AlignCenter size={14} key="c" />, t('居中', 'Center')], ['right', <AlignRight size={14} key="r" />, t('右对齐', 'Right')]]} />
        <IconBtn label={t('自动换行', 'Wrap')} on={f.wrap} onClick={() => setF({ ...f, wrap: !f.wrap })}><WrapText size={15} /></IconBtn>
      </div>
      <textarea ref={ta} className="te scroll" spellCheck={false} aria-label={t('文稿内容', 'Document')} value={text} wrap={f.wrap ? 'soft' : 'off'} onChange={(e) => change(e.target.value)} style={{ fontFamily: f.font, fontSize: f.size, fontWeight: f.bold ? 700 : 400, fontStyle: f.italic ? 'italic' : 'normal', textAlign: f.align }} />
      <footer className="f-foot"><span>{t(`${[...text.replace(/\s/g, '')].length} 字 · ${text.split('\n').length} 行`, `${text.trim() ? text.trim().split(/\s+/).length : 0} words · ${text.split('\n').length} lines`)}</span><span>{doc ? t('自动存储 · ', 'Autosaved · ') + fs.pathOf(S().nodes, doc.id) : t('尚未存储', 'Not saved yet')}</span></footer>
      {sheet && <SaveSheet name={doc?.name ?? t('未命名.txt', 'Untitled.txt')} dir={doc?.parent ?? 'documents'} exts=".txt" onSave={saveAs} onClose={() => setSheet(false)} />}
    </>
  )
}
