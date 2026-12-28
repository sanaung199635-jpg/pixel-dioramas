// 设备互联协议（手机、独立设备页、SAN GAME ROOM 共用）。
// 只有两条通道：同源标签页之间的 BroadcastChannel，以及由手机主动打开的窗口（postMessage + 来源白名单）。
// 配对：设备屏幕显示 6 位一次性配对码 → 手机输入 → 双方用 PBKDF2 派生共享密钥并互相证明 → 之后每条消息带 HMAC 签名与递增序号。
// 不扫描局域网，不访问任何真实设备。
export type Kind = 'phone' | 'tv' | 'pc' | 'room'
export interface Info { id: string; name: string; kind: Kind; caps: string[] }
export interface Port { name: string; post(m: any): void; listen(f: (m: any) => void): () => void; close?(): void }
/** 手机端看到的外部设备 */
export interface Peer { info: Info; port: Port; seen: number; key: string | null; state: any }

const te = new TextEncoder()
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('')
export const rand = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)))
export const code6 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0')
export async function derive(code: string, na: string, nb: string) {
  const k = await crypto.subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(na + '|' + nb), iterations: 60000 }, k, 256))
}
const keys = new Map<string, Promise<CryptoKey>>()
export async function mac(key: string, text: string) {
  let k = keys.get(key); if (!k) keys.set(key, (k = crypto.subtle.importKey('raw', te.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])))
  return hex(await crypto.subtle.sign('HMAC', await k, te.encode(text)))
}
const digest = async (b?: Blob) => (b ? hex(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())) : '')
const same = (a: string, b: string) => { if (typeof a !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d }
export const MAX_FILE = 64 * 1024 * 1024
const T = 'san-link/1'
const str = (v: any, n = 60) => (typeof v === 'string' ? v.slice(0, n) : '')
const okInfo = (i: any): Info | null => (i && typeof i.id === 'string' && /^[a-z0-9-]{4,40}$/.test(i.id) && ['phone', 'tv', 'pc', 'room'].includes(i.kind) ? { id: i.id, kind: i.kind, name: str(i.name, 24) || '未命名设备', caps: Array.isArray(i.caps) ? i.caps.filter((x: any) => typeof x === 'string').slice(0, 20) : [] } : null)

export const channelPort = (): Port => { const c = new BroadcastChannel('san-link'); return { name: 'tab', post: (m) => c.postMessage(m), listen: (f) => { const h = (e: MessageEvent) => f(e.data); c.addEventListener('message', h); return () => c.removeEventListener('message', h) }, close: () => c.close() } }
/** 只与指定窗口、指定来源通信 */
export const windowPort = (w: Window, origin: string): Port => ({ name: 'window', post: (m) => w.postMessage(m, origin), listen: (f) => { const h = (e: MessageEvent) => { if (e.source === w && e.origin === origin) f(e.data) }; addEventListener('message', h); return () => removeEventListener('message', h) } })

class Base {
  protected seqN = 0; protected last = new Map<string, number>(); private chain: Promise<unknown> = Promise.resolve(); protected offs: (() => void)[] = []
  constructor(public me: Info, private store: string) {}
  protected load(): Record<string, string> { try { const v = JSON.parse(localStorage.getItem(this.store) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }
  protected save(id: string, key: string | null) { const v = this.load(); if (key) v[id] = key; else delete v[id]; try { localStorage.setItem(this.store, JSON.stringify(v)) } catch { /* 隐私模式 */ } }
  protected env(t: string, o: any = {}) { return { p: T, t, from: this.me.id, ...o } }
  /** 发送已签名消息；排队保证顺序 */
  protected sign(port: Port, to: string, key: string, d: any, blob?: Blob) {
    const n = (this.seqN = Math.max(this.seqN + 1, Date.now() * 1000)), body = JSON.stringify(d)
    this.chain = this.chain.then(async () => { const h = await digest(blob); port.post(this.env('msg', { to, n, d: body, blob, m: await mac(key, `${this.me.id}>${to}|${n}|${body}|${h}`) })) }).catch((e) => console.warn('联动消息发送失败', e))
    return this.chain
  }
  protected async verify(m: any, key: string): Promise<{ d: any; blob?: Blob } | null> {
    if (typeof m.n !== 'number' || typeof m.d !== 'string' || m.d.length > 2e6 || (m.blob && (!(m.blob instanceof Blob) || m.blob.size > MAX_FILE))) return null
    if (!same(m.m, await mac(key, `${m.from}>${this.me.id}|${m.n}|${m.d}|${await digest(m.blob)}`))) return null
    if (m.n <= (this.last.get(m.from) ?? 0)) return null // 防重放
    this.last.set(m.from, m.n); try { return { d: JSON.parse(m.d), blob: m.blob } } catch { return null }
  }
  protected inbox: Promise<unknown> = Promise.resolve()
  protected queue(f: () => Promise<void>) { this.inbox = this.inbox.then(f).catch((e) => console.warn('联动消息处理失败', e)) }
  stop() { this.offs.forEach((f) => f()); this.offs = [] }
}

/** 被控制的一端：电视、电脑、游戏房 */
export class Device extends Base {
  private ask: { from: string; name: string; na: string; nb: string; code: string; tries: number; until: number; port: Port } | null = null
  private ports: Port[] = []; private on = new Map<string, Port>()
  constructor(me: Info, private h: { code(code: string | null, name: string): void; cmd(from: string, d: any, blob?: Blob): void; paired(from: string, name: string): void; state(): any }) { super(me, 'san-link:dev:' + me.id) }
  add(port: Port) { this.ports.push(port); this.offs.push(port.listen((m) => { if (m?.p === T && typeof m.from === 'string' && m.from !== this.me.id && (!m.to || m.to === this.me.id)) this.queue(() => this.take(m, port)) })); port.post(this.env('here', { info: this.me })); const bye = () => port.post(this.env('bye')); addEventListener('pagehide', bye); this.offs.push(() => { bye(); removeEventListener('pagehide', bye) }) }
  private async take(m: any, port: Port) {
    const keys = this.load(), key = keys[m.from]
    if (m.t === 'who') { port.post(this.env('here', { info: this.me, to: m.from })); if (key) { this.on.set(m.from, port); if (m.want) void this.sign(port, m.from, key, { e: 'state', s: this.h.state() }) } }
    else if (m.t === 'ask') { const code = code6(); this.ask = { from: m.from, name: str(m.name, 24) || '手机', na: str(m.na, 64), nb: rand(), code, tries: 0, until: Date.now() + 120e3, port }; this.h.code(code, this.ask.name); port.post(this.env('show', { to: m.from, nb: this.ask.nb })) }
    else if (m.t === 'prove') {
      const a = this.ask; if (!a || a.from !== m.from || a.port !== port) return
      if (Date.now() > a.until) { this.cancel(); port.post(this.env('no', { to: m.from, why: '配对码已过期，请重新配对' })); return }
      const k = await derive(a.code, a.na, a.nb)
      if (!same(m.m, await mac(k, 'phone|' + a.na + a.nb))) { a.tries++; const end = a.tries >= 4; if (end) this.cancel(); port.post(this.env('no', { to: m.from, why: end ? '错误次数过多，请重新配对' : `配对码不正确，还可以再试 ${4 - a.tries} 次`, end })); return }
      this.save(m.from, k); this.ask = null; this.h.code(null, ''); this.on.set(m.from, port); port.post(this.env('ok', { to: m.from, m: await mac(k, 'dev|' + a.nb + a.na) })); this.h.paired(m.from, a.name); void this.sign(port, m.from, k, { e: 'state', s: this.h.state() })
    } else if (m.t === 'stop') { if (this.ask?.from === m.from) this.cancel() }
    else if (m.t === 'msg') { if (!key) { port.post(this.env('no', { to: m.from, why: '尚未配对', end: true })); return } const r = await this.verify(m, key); if (!r) return; this.on.set(m.from, port); if (r.d?.c === 'unpair') { this.save(m.from, null); this.on.delete(m.from); return } this.h.cmd(m.from, r.d, r.blob) }
  }
  cancel() { this.ask = null; this.h.code(null, '') }
  /** 向所有已配对且在线的手机推送 */
  push(d: any, blob?: Blob) { const keys = this.load(); for (const [id, port] of this.on) if (keys[id]) void this.sign(port, id, keys[id], d, blob) }
  get linked() { return Object.keys(this.load()).length }
  get active() { return this.on.size }
  forget() { for (const id of Object.keys(this.load())) this.save(id, null); this.on.clear() }
}

/** 手机一端 */
export class Controller extends Base {
  peers = new Map<string, Peer>(); private ports = new Set<Port>()
  pairing: { id: string; na: string; nb: string } | null = null
  constructor(me: Info, private h: { change(): void; event(p: Peer, d: any, blob?: Blob): void; pair(stage: 'code' | 'ok' | 'err', msg: string, end?: boolean): void }) { super(me, 'san-link:keys'); const k = this.load(); for (const i of this.known()) if (k[i.id]) this.peers.set(i.id, { info: i, port: { name: i.kind === 'room' ? 'window' : 'tab', post() {}, listen: () => () => {} }, seen: 0, key: k[i.id], state: null }) }
  /** 记住已配对设备的名称，离线时也能列出和解除 */
  private known(): Info[] { try { return (JSON.parse(localStorage.getItem('san-link:info') || '[]') as any[]).map(okInfo).filter((x): x is Info => !!x) } catch { return [] } }
  private note(i: Info | null, id: string) { try { localStorage.setItem('san-link:info', JSON.stringify([...this.known().filter((x) => x.id !== id), ...(i ? [i] : [])])) } catch { /* 忽略 */ } }
  add(port: Port) { this.ports.add(port); const off = port.listen((m) => { if (m?.p === T && typeof m.from === 'string' && m.from !== this.me.id && (!m.to || m.to === this.me.id)) this.queue(() => this.take(m, port)) }); this.offs.push(off); port.post(this.env('who', { want: 1 })); return () => { off(); this.ports.delete(port); for (const p of this.peers.values()) if (p.port === port) p.seen = 0; this.h.change() } }
  private async take(m: any, port: Port) {
    if (m.t === 'here') { const i = okInfo(m.info); if (!i || i.id !== m.from || i.kind === 'phone') return; const p = this.peers.get(i.id), key = this.load()[i.id] ?? null, fresh = !p || !p.seen; if (p) Object.assign(p, { info: i, port, seen: Date.now(), key }); else this.peers.set(i.id, { info: i, port, seen: Date.now(), key, state: null }); if (fresh) { if (key) port.post(this.env('who', { to: i.id, want: 1 })); this.h.change() } return }
    const p = this.peers.get(m.from); if (!p || p.port !== port) return
    if (m.t === 'bye') { p.seen = 0; this.h.change() }
    else if (m.t === 'show' && this.pairing?.id === m.from) { this.pairing!.nb = str(m.nb, 64); this.h.pair('code', '') }
    else if (m.t === 'no') { if (m.end && !this.pairing && p.key) { p.key = null; this.save(p.info.id, null); this.h.change() } if (this.pairing?.id === m.from) { if (m.end) this.pairing = null; this.h.pair('err', str(m.why, 80), !!m.end) } }
    else if (m.t === 'ok' && this.pairing?.id === m.from && this.trial) { const a = this.pairing!; if (!same(m.m, await mac(this.trial, 'dev|' + a.nb + a.na))) { this.h.pair('err', '无法确认设备身份，配对已取消', true); this.pairing = null; return } p.key = this.trial; this.save(p.info.id, p.key); this.note(p.info, p.info.id); this.pairing = null; this.trial = ''; this.h.pair('ok', p.info.name); this.h.change() }
    else if (m.t === 'msg' && p.key) { const r = await this.verify(m, p.key); if (!r) return; p.seen = Date.now(); if (r.d?.e === 'state') { p.state = r.d.s; this.h.change() } else this.h.event(p, r.d, r.blob) }
  }
  private trial = ''
  scan() { for (const p of this.ports) p.post(this.env('who')); let ch = false; for (const p of this.peers.values()) if (p.seen && Date.now() - p.seen > 9000) { p.seen = 0; ch = true } if (ch) this.h.change() }
  pair(id: string) { const p = this.peers.get(id); if (!p) return; this.pairing = { id, na: rand(), nb: '' }; p.port.post(this.env('ask', { to: id, name: this.me.name, na: this.pairing.na })) }
  async prove(code: string) { const a = this.pairing, p = a && this.peers.get(a.id); if (!a || !p || !a.nb) return; this.trial = await derive(code, a.na, a.nb); p.port.post(this.env('prove', { to: a.id, m: await mac(this.trial, 'phone|' + a.na + a.nb) })) }
  stopPair() { const a = this.pairing, p = a && this.peers.get(a.id); if (p) p.port.post(this.env('stop', { to: a!.id })); this.pairing = null }
  send(id: string, d: any, blob?: Blob) { const p = this.peers.get(id); if (!p?.key || !p.seen) return false; void this.sign(p.port, id, p.key, d, blob); return true }
  unpair(id: string) { const p = this.peers.get(id); if (p?.key) { void this.sign(p.port, id, p.key, { c: 'unpair' }); p.key = null; p.state = null } this.save(id, null); this.note(null, id); if (p && !p.seen) this.peers.delete(id); this.h.change() }
}
