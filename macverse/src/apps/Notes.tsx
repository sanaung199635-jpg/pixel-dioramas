import { useEffect, useMemo, useRef, useState } from 'react'
import { Bold, Italic, List, ListChecks, ListOrdered, Pin, SquarePen, Strikethrough, StickyNote, Trash2, Underline, Highlighter } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useMenus, useT, useWinKeys } from '../os/hooks'
import { uid } from '../core/util'
import { Bar, Empty, IconBtn, SearchBox, Side, SideItem } from './ui'

interface Note { id: string; html: string; text: string; at: number; pin?: boolean }
interface Data { list: Note[]; bin?: Note[] }
const FIRST: Note = {
  id: 'n0', at: Date.now(), pin: true, text: '欢迎使用备忘录\n粗体、斜体、列表与核对清单都可以直接使用。\n看一遍开场动画\n把电脑拆开\n在 Safari 里打开 macverse.local',
  html: '<h1>欢迎使用备忘录</h1><p><b>粗体</b>、<i>斜体</i>、列表与核对清单都可以直接使用，内容会自动保存。</p><ul class="ck"><li class="done">看一遍开场动画</li><li>把电脑拆开</li><li>在 Safari 里打开 macverse.local</li></ul>',
}
const titleOf = (n: Note) => n.text.trim().split('\n')[0]?.slice(0, 60)
const textOf = (el: HTMLElement) => (el.innerText ?? '').replace(/\n{2,}/g, '\n').trim()

export function Notes({ win, props }: AppProps) {
  const t = useT(), { rig } = useCtx()
  const lang = useOS((s) => s.settings.lang)
  const [d, setD] = useData<Data>('notes', { list: [FIRST], bin: [] })
  const [cur, setCur] = useState<string | null>(props.note ?? d.list[0]?.id ?? null)
  const [q, setQ] = useState('')
  const [folder, setFolder] = useState<'all' | 'bin'>('all')
  const [fmt, setFmt] = useState<Record<string, boolean>>({})
  const ed = useRef<HTMLDivElement>(null)
  useEffect(() => { if (props.note) { setFolder('all'); setQ(''); setCur(props.note) } }, [props.note, props.nonce])
  const src = folder === 'all' ? d.list : d.bin ?? []
  const list = useMemo(() => src.filter((n) => !q || n.text.toLowerCase().includes(q.toLowerCase())).sort((a, b) => +!!b.pin - +!!a.pin || b.at - a.at), [src, q])
  const note = src.find((n) => n.id === cur)

  const add = () => { const n = { id: uid(), html: '', text: '', at: Date.now() }; setD((p) => ({ ...p, list: [n, ...p.list] })); setFolder('all'); setQ(''); setCur(n.id) }
  const upd = (id: string, p: Partial<Note>) => setD((x) => ({ ...x, list: x.list.map((n) => (n.id === id ? { ...n, ...p } : n)) }))
  const del = (id: string) => {
    const i = list.findIndex((n) => n.id === id), next = list[i + 1] ?? list[i - 1]
    if (folder === 'bin') setD((p) => ({ ...p, bin: (p.bin ?? []).filter((n) => n.id !== id) }))
    else setD((p) => { const n = p.list.find((x) => x.id === id)!; return { list: p.list.filter((x) => x.id !== id), bin: n.text.trim() ? [{ ...n, pin: false }, ...(p.bin ?? [])] : p.bin } })
    setCur(next?.id ?? null)
  }
  const restore = (id: string) => { setD((p) => ({ list: [p.bin!.find((n) => n.id === id)!, ...p.list], bin: p.bin!.filter((n) => n.id !== id) })); setFolder('all'); setCur(id) }

  // 编辑器是非受控的：仅在切换备忘录时写入 DOM，输入法组合期间不会被打断
  useEffect(() => { const e = ed.current; if (!e || !note) return; e.innerHTML = note.html; if (!note.html && folder === 'all') setTimeout(() => e.focus({ preventScroll: true }), 40) }, [cur, folder, !!note])
  const save = () => { const e = ed.current; if (e && note && folder === 'all') upd(note.id, { html: e.innerHTML, text: textOf(e), at: Date.now() }) }
  const state = () => { const r: Record<string, boolean> = {}; for (const k of ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList']) try { r[k] = document.queryCommandState(k) } catch {} setFmt(r) }
  const cmd = (c: string, v?: string) => { ed.current?.focus({ preventScroll: true }); document.execCommand(c, false, v); save(); state() }
  const check = () => {
    ed.current?.focus({ preventScroll: true })
    let li = (getSelection()?.anchorNode as HTMLElement | null)
    const ul = (li?.nodeType === 3 ? li.parentElement : li)?.closest?.('ul')
    if (ul && ed.current!.contains(ul)) ul.classList.toggle('ck')
    else { document.execCommand('insertUnorderedList'); li = getSelection()?.anchorNode as HTMLElement; (li?.nodeType === 3 ? li.parentElement : li)?.closest?.('ul')?.classList.add('ck') }
    save(); state()
  }
  const click = (e: React.MouseEvent) => { const li = (e.target as HTMLElement).closest('ul.ck > li') as HTMLElement | null; if (li && folder === 'all') { const r = li.getBoundingClientRect(); if (e.clientX < r.left + 2) { li.classList.toggle('done'); save() } } }
  const key = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) setTimeout(() => { const n = getSelection()?.anchorNode as HTMLElement | null, li = (n?.nodeType === 3 ? n.parentElement : n)?.closest?.('ul.ck > li'); if (li && !li.textContent) li.classList.remove('done') }) }
  useWinKeys(win, (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF' && !e.shiftKey) { e.preventDefault(); rig.osEl!.querySelector<HTMLInputElement>(`[data-win="${win}"] .sbox input`)?.focus() } })
  useMenus(win, [
    { label: 'file', items: () => [{ label: t('新建备忘录', 'New Note'), on: add }, { label: note?.pin ? t('取消置顶', 'Unpin') : t('置顶备忘录', 'Pin Note'), disabled: !note || folder === 'bin', on: () => upd(note!.id, { pin: !note!.pin }) }, { label: t('删除备忘录', 'Delete Note'), disabled: !note, on: () => del(note!.id) }, { sep: true }] },
    { label: t('格式', 'Format'), items: () => [{ label: t('标题', 'Title'), on: () => cmd('formatBlock', 'h1') }, { label: t('小标题', 'Heading'), on: () => cmd('formatBlock', 'h2') }, { label: t('正文', 'Body'), on: () => cmd('formatBlock', 'p') }, { sep: true }, { label: t('粗体', 'Bold'), on: () => cmd('bold') }, { label: t('斜体', 'Italic'), on: () => cmd('italic') }, { label: t('下划线', 'Underline'), on: () => cmd('underline') }, { label: t('核对清单', 'Checklist'), on: check }, { label: t('清除格式', 'Clear Formatting'), on: () => cmd('removeFormat') }] },
  ])
  const when = (v: number) => { const a = new Date(v), n = new Date(), l = lang === 'en' ? 'en-US' : 'zh-CN'; return a.toDateString() === n.toDateString() ? a.toLocaleTimeString(l, { hour: '2-digit', minute: '2-digit' }) : a.toLocaleDateString(l, { month: 'numeric', day: 'numeric' }) }
  return (
    <div className="split">
      <Side className="nt-f"><h6>MacVerse</h6><SideItem on={folder === 'all'} icon={<StickyNote size={15} />} count={d.list.length} onClick={() => { setFolder('all'); setCur(d.list[0]?.id ?? null) }}>{t('所有备忘录', 'All Notes')}</SideItem><SideItem on={folder === 'bin'} icon={<Trash2 size={15} />} count={d.bin?.length ?? 0} onClick={() => { setFolder('bin'); setCur(d.bin?.[0]?.id ?? null) }}>{t('最近删除', 'Recently Deleted')}</SideItem></Side>
      <div className="nt-l"><Bar><b className="bar-t">{folder === 'all' ? t('备忘录', 'Notes') : t('最近删除', 'Deleted')}</b><i className="grow" /><IconBtn label={t('删除', 'Delete')} disabled={!note} onClick={() => del(note!.id)}><Trash2 size={15} /></IconBtn></Bar>
        <div className="scroll">{list.map((n) => <button key={n.id} className={`nt-i ${n.id === cur ? 'on' : ''}`} onClick={() => setCur(n.id)}><b>{n.pin && <Pin size={11} />}{titleOf(n) || t('新备忘录', 'New Note')}</b><span><time>{when(n.at)}</time> {n.text.trim().split('\n')[1]?.slice(0, 40) || t('没有其他文本', 'No additional text')}</span></button>)}{!list.length && <p className="none">{q ? t('没有匹配的备忘录', 'No matches') : t('没有备忘录', 'No notes')}</p>}</div></div>
      <div className="main"><Bar><IconBtn label={t('新建备忘录', 'New note')} onClick={add}><SquarePen size={16} /></IconBtn><i className="grow" />
        {folder === 'all' ? <><select data-nodrag aria-label={t('段落样式', 'Paragraph style')} value="" disabled={!note} onChange={(e) => cmd('formatBlock', e.target.value)}><option value="" disabled>Aa</option><option value="h1">{t('标题', 'Title')}</option><option value="h2">{t('小标题', 'Heading')}</option><option value="p">{t('正文', 'Body')}</option></select>
          {([['bold', Bold, '粗体', 'Bold'], ['italic', Italic, '斜体', 'Italic'], ['underline', Underline, '下划线', 'Underline'], ['strikeThrough', Strikethrough, '删除线', 'Strikethrough'], ['insertUnorderedList', List, '项目符号', 'Bullets'], ['insertOrderedList', ListOrdered, '编号列表', 'Numbered']] as const).map(([c, I, z, e]) => <IconBtn key={c} on={fmt[c]} disabled={!note} label={t(z, e)} onClick={() => cmd(c)}><I size={15} /></IconBtn>)}
          <IconBtn label={t('高亮', 'Highlight')} disabled={!note} onClick={() => cmd('hiliteColor', '#ffe066')}><Highlighter size={15} /></IconBtn><IconBtn label={t('核对清单', 'Checklist')} disabled={!note} onClick={check}><ListChecks size={16} /></IconBtn></>
          : note && <button className="btn" onClick={() => restore(note.id)}>{t('恢复', 'Recover')}</button>}
        <i className="grow" /><SearchBox v={q} on={setQ} /></Bar>
        {note ? <div ref={ed} key={note.id + folder} className="nt-ed scroll" contentEditable={folder === 'all'} suppressContentEditableWarning spellCheck={false} role="textbox" aria-multiline aria-label={t('备忘录内容', 'Note body')} data-ph={t('开始输入…', 'Start typing…')} onInput={save} onKeyUp={state} onMouseUp={state} onClick={click} onKeyDown={key} /> : <Empty icon={<StickyNote size={40} strokeWidth={1.200} />} title={t('没有选中的备忘录', 'No note selected')}><button className="btn pri" onClick={add}>{t('新建备忘录', 'New Note')}</button></Empty>}
      </div>
    </div>
  )
}
