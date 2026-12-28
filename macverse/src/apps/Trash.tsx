import { useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useLocal, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import { Thumb } from '../os/Desktop'
import { emptyTrash } from '../os/Dock'
import { Bar, Empty } from './ui'
import { fmtBytes } from '../core/util'

export function Trash({ win }: AppProps) {
  const { os } = useCtx(), t = useT(), local = useLocal()
  const nodes = useOS((s) => s.nodes)
  const [sel, setSel] = useState<string[]>([])
  const list = fs.sorted(fs.children(nodes, 'trash'))
  const S = () => os.getState()
  const cur = sel.filter((i) => nodes[i]?.parent === 'trash')
  const restore = (ids: string[]) => { S().fsDo((n) => os.setState({ nodes: fs.restore(n, ids) })); setSel([]) }
  const erase = async (ids: string[]) => { const ok = await S().ask({ title: ids.length === 1 ? t(`确定要永久删除“${nodes[ids[0]].name}”吗？`, `Permanently delete “${nodes[ids[0]].name}”?`) : t(`确定要永久删除这 ${ids.length} 个项目吗？`, `Permanently delete these ${ids.length} items?`), body: t('此操作无法撤销。', 'You can’t undo this.'), ok: t('删除', 'Delete'), danger: true, icon: 'trash' }); if (ok) { S().eraseNodes(ids); setSel([]) } }
  useWinKeys(win, (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') { e.preventDefault(); setSel(list.map((n) => n.id)) } if (e.key === 'Delete' && cur.length) erase(cur) })
  return (
    <>
      <Bar className="inset" title={t('废纸篓', 'Trash')}><i className="grow" /><button className="btn" disabled={!cur.length} onClick={() => restore(cur)}><RotateCcw size={13} /> {t('放回原处', 'Put Back')}</button><button className="btn" disabled={!cur.length} onClick={() => erase(cur)}>{t('立即删除', 'Delete')}</button><button className="btn danger" disabled={!list.length} onClick={() => emptyTrash(os)}>{t('清空', 'Empty')}</button></Bar>
      <div className="f-body scroll" onClick={() => setSel([])}>
        {!list.length ? <Empty icon={<Trash2 size={44} strokeWidth={1.200} />} title={t('废纸篓是空的', 'Trash is empty')} />
          : <table className="f-list"><thead><tr><th>{t('名称', 'Name')}</th><th>{t('原位置', 'Original Location')}</th><th>{t('大小', 'Size')}</th></tr></thead><tbody>{list.map((n) => <tr key={n.id} data-node={n.name} className={cur.includes(n.id) ? 'sel' : ''} onClick={(e) => { e.stopPropagation(); setSel(e.ctrlKey || e.metaKey ? (cur.includes(n.id) ? cur.filter((x) => x !== n.id) : [...cur, n.id]) : [n.id]) }} onDoubleClick={() => restore([n.id])} onContextMenu={(e) => { e.preventDefault(); const p = local(e.clientX, e.clientY); const ids = cur.includes(n.id) ? cur : [n.id]; setSel(ids); os.setState({ menu: { ...p, items: [{ label: t('放回原处', 'Put Back'), on: () => restore(ids) }, { label: t('立即删除…', 'Delete Immediately…'), danger: true, on: () => { erase(ids) } }] } }) }}><td><Thumb n={n} size={18} />{n.name}</td><td>{n.from && nodes[n.from] ? fs.pathOf(nodes, n.from) : t('桌面', 'Desktop')}</td><td>{fmtBytes(fs.totalSize(nodes, n.id))}</td></tr>)}</tbody></table>}
      </div>
      <footer className="f-foot"><span>{t(`${list.length} 项 · 双击放回原处`, `${list.length} items · double-click to put back`)}</span></footer>
    </>
  )
}
