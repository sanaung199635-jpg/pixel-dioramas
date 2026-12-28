// 真实触发校验：在真实运行的游戏里推进到得分 / 完成一圈等状态，确认事件上报并解锁对应奖杯。
// 用法：node tests/events.mjs [racing hop-twins …]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep } from './lib.mjs'
const b = await launch(), o = await open(b, { view: 'full' }); await o.until(() => __sgr.rig.ready, null, 60000); await boot(o)
const ev = (c) => o.st((x) => __sgr.host.eval(x), c), out = []
const K = async (k, ms) => { await o.p.keyboard.down(k); await sleep(ms); await o.p.keyboard.up(k); await sleep(40) }
export const G = {
  2048: async (stop) => { for (let i = 0; i < 260 && !(await stop()); i++) for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowUp']) await K(k, 25) },
  trex: async (stop) => { await K('Space', 60); for (let i = 0; i < 200 && !(await stop()); i++) await sleep(150) },
  tower: async (stop) => { await K('Space', 80); await sleep(2300); for (let i = 0; i < 14 && !(await stop()); i++) { await K('Space', 60); await sleep(1700) } },
  avalanche: async (stop) => { await K('Space', 80); for (let i = 0; i < 30 && !(await stop()); i++) { await K('Space', 500); await K('KeyD', 200) } },
  q1k3: async (stop) => { await K('Space', 80); await sleep(2300); for (let i = 0; i < 20 && !(await stop()); i++) { await K('KeyC', 700); await K('KeyW', 300) } },
  'neon-rumble': async (stop) => { for (let i = 0; i < 4; i++) { await K('Space', 80); await sleep(550) } await sleep(2600); while (!(await stop())) { await K('KeyD', 120); await K('KeyJ', 60); await K('KeyI', 60); await K('Space', 60); await K('KeyC', 60) } },
  'pitch-duel': async (stop) => { await K('Space', 80); await sleep(2300); while (!(await stop())) { await K('KeyD', 500); await K('KeyJ', 120); await K('Space', 60); await K('KeyW', 120) } },
  antigravity: async (stop) => { await K('Space', 80); while (!(await stop())) await sleep(400) },
  'radius-raid': async (stop) => { await sleep(500); await K('Space', 80); while (!(await stop())) await sleep(400) },
  'hop-twins': async (stop) => { await K('Space', 80); while (!(await stop())) { await K('KeyD', 700); await K('Space', 150) } },
  astray: async (stop) => { for (let i = 0; i < 40 && !(await stop()); i++) for (const k of ['KeyD', 'KeyW', 'KeyA', 'KeyS']) await K(k, 250) },
}
const ids = process.argv.slice(2)
for (const id of ids) {
  await o.st((id) => { __sgr.host.log.length = 0; __sgr.power.play(id) }, id); await o.until(() => __sgr.room().session?.phase === 'running' && __sgr.room().session.status !== 'loading', null, 25000); await sleep(600)
  const logs = () => o.st(() => __sgr.host.log.filter((x) => x.t === 'event').map((x) => x.name + ' ' + JSON.stringify(x.data ?? {})))
  const t0 = Date.now(), stop = async () => (await logs()).length > 0 || Date.now() - t0 > 24000
  await G[id]?.(stop); await sleep(300)
  const r = { id, events: [...new Set(await logs())].slice(0, 6), trophies: await o.st((id) => Object.keys(__sgr.profile().trophies), id), best: await o.st((id) => __sgr.profile().stats[id]?.best, id) }; out.push(r); console.log(JSON.stringify(r))
  await o.st(() => __sgr.power.quitGame()); await sleep(500)
}
mkdirSync(join(ROOT, 'tests/results'), { recursive: true }); writeFileSync(join(ROOT, 'tests/results', `events-${ids.join('_')}.json`), JSON.stringify(out, null, 1)); await b.close()
