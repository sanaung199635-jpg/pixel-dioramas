// 文件右键菜单，桌面与访达共用。
import type { MacCtx } from '../machine/context'
import type { MenuItem } from './store'
import * as fs from './vfs'
import { nodeBlob } from './hooks'
import { download, fmtBytes } from '../core/util'
import { appOf, type AppId } from '../apps/registry'

export async function exportNodes(c: MacCtx, ids: string[]) {
  const s = c.os.getState()
  const files: fs.FNode[] = []
  const walk = (id: string) => { const n = s.nodes[id]; if (!n) return; n.type === 'file' ? files.push(n) : fs.children(s.nodes, id).forEach((k) => walk(k.id)) }
  ids.forEach(walk)
  if (!files.length) { s.ask({ title: s.t('没有可导出的文件', 'Nothing to export'), cancel: null }); return }
  for (const f of files) { try { download(await nodeBlob(f), f.name); await new Promise((r) => setTimeout(r, 160)) } catch (e) { s.notify('finder', s.t('导出失败', 'Export failed'), `${f.name}: ${(e as Error).message}`) } }
}
export function getInfo(c: MacCtx, id: string) {
  const s = c.os.getState(), n = s.nodes[id], d = (v: number) => new Date(v).toLocaleString(s.settings.lang === 'en' ? 'en-US' : 'zh-CN')
  s.ask({ title: n.name, icon: 'finder', cancel: null, body: [`${s.t('类型', 'Kind')}: ${n.type === 'dir' ? s.t('文件夹', 'Folder') : n.mime || fs.ext(n.name).toUpperCase() || s.t('文稿', 'Document')}`, `${s.t('大小', 'Size')}: ${fmtBytes(fs.totalSize(s.nodes, id))}`, `${s.t('位置', 'Where')}: ${fs.pathOf(s.nodes, n.parent ?? 'root')}`, `${s.t('创建时间', 'Created')}: ${d(n.ctime)}`, `${s.t('修改时间', 'Modified')}: ${d(n.mtime)}`].join('\n') })
}
export function nodeMenu(c: MacCtx, ids: string[], o: { rename: () => void }): MenuItem[] {
  const { os } = c, s = os.getState(), t = s.t, n = s.nodes[ids[0]]
  if (!n) return []
  const one = ids.length === 1, k = fs.kindOf(n)
  const withApps: AppId[] = n.type === 'dir' ? [] : k === 'image' ? ['photos', 'paint'] : k === 'code' ? ['vscode', 'textedit', ...(/html?$/.test(fs.ext(n.name)) ? (['safari'] as AppId[]) : [])] : k === 'text' ? ['textedit', 'vscode'] : k === 'audio' ? ['music'] : k === 'video' ? ['quicktime'] : []
  const sys = ids.some((i) => s.nodes[i]?.sys)
  return [
    { label: t('打开', 'Open'), on: () => ids.forEach((i) => os.getState().openNode(i)) },
    ...(one && withApps.length ? [{ label: t('打开方式', 'Open With'), sub: withApps.map((a) => ({ label: t(appOf(a).zh, appOf(a).en), on: () => { os.getState().open(a, { node: n.id }) } })) }] : []),
    { sep: true },
    { label: t('显示简介', 'Get Info'), disabled: !one, on: () => getInfo(c, n.id) },
    { label: t('重新命名', 'Rename'), disabled: !one || sys, on: o.rename },
    { label: t('复制', 'Duplicate'), disabled: sys, on: () => os.getState().fsDo((ns) => os.setState({ nodes: fs.copy(ns, ids, n.parent!)[0] })) },
    { sep: true },
    { label: t('拷贝', 'Copy'), on: () => os.setState({ clip: { op: 'copy', ids } }) },
    { label: t('剪切', 'Cut'), disabled: sys, on: () => os.setState({ clip: { op: 'cut', ids } }) },
    ...(n.type === 'dir' && one ? [{ label: t('粘贴到此文件夹', 'Paste Into Folder'), disabled: !s.clip, on: () => os.getState().paste(n.id) }] : []),
    ...(k === 'image' && one ? [{ label: t('设为桌面壁纸', 'Set as Wallpaper'), on: () => os.getState().conf({ wallpaper: n.blob ? `blob:${n.blob}` : n.gen!.slice(5) }) }] : []),
    { label: t('导出到真实电脑…', 'Export to Your Computer…'), on: () => { exportNodes(c, ids) } },
    { sep: true },
    { label: t('移到废纸篓', 'Move to Trash'), danger: true, disabled: sys, on: () => os.getState().fsDo((ns) => os.setState({ nodes: fs.trash(ns, ids) })) },
  ]
}
