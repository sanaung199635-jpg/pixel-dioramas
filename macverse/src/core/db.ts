// IndexedDB 薄封装：kv 存放各层系统状态，blobs 存放用户主动导入的二进制文件。
import { openDB, type IDBPDatabase } from 'idb'

const NAME = 'macverse'
let dbp: Promise<IDBPDatabase> | null = null

function db() {
  if (!dbp) {
    dbp = openDB(NAME, 1, {
      upgrade(d) {
        d.createObjectStore('kv')
        d.createObjectStore('blobs')
      },
    })
  }
  return dbp
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    return (await (await db()).get('kv', key)) as T | undefined
  } catch (e) {
    console.warn('[MacVerse] 本地存储读取失败，将使用默认数据', e)
    return undefined
  }
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key)
}
export async function blobPut(id: string, blob: Blob) {
  await (await db()).put('blobs', blob, id)
}
export async function blobGet(id: string): Promise<Blob | undefined> {
  return (await (await db()).get('blobs', id)) as Blob | undefined
}
export async function blobDel(id: string) {
  await (await db()).delete('blobs', id)
}

/** 清除某一层（或全部）虚拟系统的数据 */
export async function wipe(prefix?: string) {
  const d = await db()
  for (const store of ['kv', 'blobs'] as const) {
    const keys = (await d.getAllKeys(store)) as string[]
    const tx = d.transaction(store, 'readwrite')
    for (const k of keys) if (!prefix || k.startsWith(prefix)) tx.store.delete(k)
    await tx.done
  }
}

type SaveJob = { timer: number; get: () => unknown }
const jobs = new Map<string, SaveJob>()
let frozen = false
/** 重置系统时冻结写入，避免 pagehide 把旧数据又写回去 */
export function freezeSaves() {
  frozen = true
  jobs.forEach((j) => clearTimeout(j.timer))
  jobs.clear()
}
/** 去抖保存；页面隐藏时立即落盘 */
export function saveSoon(key: string, get: () => unknown, ms = 250) {
  if (frozen) return
  const prev = jobs.get(key)
  if (prev) clearTimeout(prev.timer)
  const timer = window.setTimeout(() => flush(key), ms)
  jobs.set(key, { timer, get })
}
function flush(key: string) {
  const j = jobs.get(key)
  if (!j || frozen) return
  jobs.delete(key)
  clearTimeout(j.timer)
  kvSet(key, j.get()).catch((e) => console.warn('[MacVerse] 保存失败', key, e))
}
export function flushAll() {
  ;[...jobs.keys()].forEach(flush)
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushAll)
  document.addEventListener('visibilitychange', () => document.hidden && flushAll())
}
