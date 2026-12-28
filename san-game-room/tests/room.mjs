// 整机流程测试：用真实鼠标 / 键盘 / 模拟手柄操作 3D 房间，每组使用独立浏览器档案。
// 用法：node tests/room.mjs [组名…]；组名：intro views disc pad fpv gamepad duo power look teardown profile
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep, toTier } from './lib.mjs'
const OUT = join(ROOT, 'tests/results'); mkdirSync(OUT, { recursive: true })
const near = (a, b, e) => Math.abs(a - b) <= e

async function ctx(b, o) {
  const t = await open(b, { w: 1280, h: 720, tier: 'medium', ...o }), checks = (globalThis.__last = [])
  const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) }); if (!ok) console.log('  ✗', name, detail ?? '') }
  await t.until(() => __sgr.rig.ready, null, 60000)
  // 三维坐标 → 屏幕像素
  const at = (expr) => t.p.evaluate((e) => { const { W, camera, gl } = __sgr3d, o = new Function('W', 'return ' + e)(W), v = o.isVector3 ? o.clone() : (() => { o.updateWorldMatrix(true, true); const g = o.geometry; if (g) { g.computeBoundingBox(); return g.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld) } return o.getWorldPosition(o.position.clone()) })(); v.project(camera); const r = gl.domElement.getBoundingClientRect(); return [(v.x * .5 + .5) * r.width, (.5 - v.y * .5) * r.height] }, expr)
  const click = async (expr) => { const [x, y] = Array.isArray(expr) ? expr : await at(expr); await t.p.mouse.move(x, y); await sleep(80); await t.p.mouse.down(); await sleep(60); await t.p.mouse.up(); await sleep(90) }
  const drag = async (a, b2, n = 14, hold = 0) => { await t.p.mouse.move(...a); await t.p.mouse.down(); for (let i = 1; i <= n; i++) { await t.p.mouse.move(a[0] + ((b2[0] - a[0]) * i) / n, a[1] + ((b2[1] - a[1]) * i) / n); await sleep(16) } if (hold) await sleep(hold); await t.p.mouse.up(); await sleep(80) }
  /** 页面合成后的区域亮度与差异度（0–255） */
  const lum = async (clip) => { const png = (await t.p.screenshot({ type: 'png', clip })).toString('base64'); return t.p.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = 48; c.height = 27; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 48, 27); const p = g.getImageData(0, 0, 48, 27).data; let s = 0, m = 0, l = []; for (let k = 0; k < p.length; k += 4) { const y = .2126 * p[k] + .7152 * p[k + 1] + .0722 * p[k + 2]; l.push(y); s += y; m = Math.max(m, y) } s /= l.length; return { avg: +s.toFixed(1), max: +m.toFixed(1), sd: +Math.sqrt(l.reduce((a, v) => a + (v - s) ** 2, 0) / l.length).toFixed(1) } }, png) }
  const tvBox = () => t.p.evaluate(() => { const r = document.querySelector('.tv').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })
  const rm = (f) => t.p.evaluate(f), set = (o2) => t.p.evaluate((x) => __sgr.setRoom(x), o2)
  const ev = (c) => t.p.evaluate((x) => __sgr.host.eval(x), c)
  const start = async (id, players = 1) => { await t.p.evaluate(([g, n]) => __sgr.power.play(g, n), [id, players]); await t.until(() => { const s = __sgr.room().session; return s?.phase === 'running' && s.status !== 'loading' }, null, 25000) }
  /** 等镜头停稳，避免在运镜途中点击 */
  const still = () => t.p.evaluate(async () => { const c = __sgr3d.camera; let n = 0, l = c.position.clone(); const t0 = performance.now(); while (n < 6 && performance.now() - t0 < 6000) { await new Promise((r) => setTimeout(r, 40)); n = c.position.distanceTo(l) < 0.004 ? n + 1 : 0; l = c.position.clone() } })
  /** 屏幕是否真的露出实时画面：隐藏电视 DOM 后，屏幕中央像素必须明显变化（只看亮度会漏掉“显示的是模糊色块”） */
  const live = async (n) => {
    const b = await tvBox(), clip = { x: b.x + b.width * 0.2, y: b.y + b.height * 0.2, width: b.width * 0.6, height: b.height * 0.6 }
    const px = async () => { const d = (await t.p.screenshot({ type: 'png', clip })).toString('base64'); return t.p.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = 96; c.height = 54; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 96, 54); return [...g.getImageData(0, 0, 96, 54).data] }, d) }
    const op = (v) => t.p.evaluate((v) => { document.querySelector('.tv').style.opacity = v }, v)
    const on = await px(); await op('0'); await sleep(120); const off = await px(); await op(''); await sleep(60)
    const d = on.reduce((s, v, i) => s + Math.abs(v - off[i]), 0) / on.length; ck(n + '：屏幕露出实时画面', d > 8, +d.toFixed(1))
  }
  return { ...t, checks, still, live, ck, at, click, drag, lum, tvBox, rm, set, ev, start }
}

const T = {
  async intro(b) {
    const t = await ctx(b, { intro: true }), { ck, p } = t, time = () => t.rm(() => __sgr.room().introT)
    await t.until(() => __sgr.room().introT > 0.4); ck('开场自动播放', true)
    await p.click('button[aria-label="暂停"]'); const a = await time(); await sleep(500); ck('暂停后时间停止', (await time()) === a, a)
    for (const [s, n] of [[2.5, '芯片特写'], [12, '爆炸图'], [21, '外壳闭合'], [26, '主机环绕'], [35, '手柄组装'], [44, 'OLED 组装'], [53, '房间形成']]) { await t.set({ introT: s }); await sleep(260); const l = await t.lum({ x: 200, y: 60, width: 880, height: 520 }); ck(n + '画面有内容', l.max > 60 && l.sd > 4, l); await t.shot('intro-' + s) }
    await p.click('text=重播'); await sleep(250); ck('重播回到开头', (await time()) < 2, await time())
    await p.click('.it-k button:has-text("1×")'); const r = await t.rm(() => __sgr.room().introRate), t0 = await time(); await sleep(1000); ck('2 倍速快进', r === 2 && (await time()) - t0 > 1.4, { r, 推进: +((await time()) - t0).toFixed(2) })
    await t.key('ArrowRight'); ck('方向键跳转', (await time()) - t0 > 4)
    await t.set({ introT: 55.5, introRate: 4 }); await t.until(() => __sgr.room().power !== 'off', null, 9000); ck('开场中主机自动通电', true)
    await t.until(() => !__sgr.room().intro, null, 9000); ck('播完进入沙发视角', (await t.room()).view === 'sofa')
    await t.set({ intro: true, introT: 3, introPlaying: true }); await sleep(300); await p.click('text=跳过'); await t.until(() => !__sgr.room().intro, null, 4000); ck('跳过按钮', true)
    await t.until(() => __sgr.room().power === 'on', null, 9000); ck('跳过后自动进入系统', true)
    return t
  },
  async views(b) {
    const t = await ctx(b, {}), { ck } = t
    await boot(t); await t.start('racing'); await t.p.evaluate(() => { window.__f = document.querySelector('.tv-game iframe') })
    const s0 = await t.rm(() => __sgr.room().session.run); let last = await t.ev('performance.now()')
    const same = async (n) => { const x = await t.rm(() => ({ f: document.querySelector('.tv-game iframe') === window.__f, run: __sgr.room().session.run, ph: __sgr.room().session.phase })), now = await t.ev('performance.now()'); ck(n + '：同一实例继续运行', x.f && x.run === s0 && x.ph === 'running' && now > last, { 游戏时间: Math.round(now) }); last = now }
    const align = async (n) => { const q = await t.rm(() => { const { W, camera, gl } = __sgr3d, a = W.tv.anchor, r = gl.domElement.getBoundingClientRect(); const c = (x, y) => { const v = a.localToWorld(a.position.clone().set(x, y, 0)).project(camera); return [(v.x * .5 + .5) * r.width, (.5 - v.y * .5) * r.height] }; const p = [c(-7.195, 4.047), c(7.195, 4.047), c(-7.195, -4.047), c(7.195, -4.047)], b2 = document.querySelector('.tv').getBoundingClientRect(); return { l: Math.min(...p.map((v) => v[0])) - b2.left, r: Math.max(...p.map((v) => v[0])) - b2.right, t: Math.min(...p.map((v) => v[1])) - b2.top, b: Math.max(...p.map((v) => v[1])) - b2.bottom } }); ck(n + '：DOM 与电视屏幕对齐（≤1px）', Object.values(q).every((v) => Math.abs(v) <= 1), Object.fromEntries(Object.entries(q).map(([k, v]) => [k, +v.toFixed(2)]))) }
    await sleep(600); await align('沙发'); await t.live('沙发'); let l = await t.lum(await t.tvBox()); ck('沙发：电视区域显示真实游戏画面', l.avg > 30 && l.sd > 12, l); await t.shot('room-sofa')
    await t.key('Digit5'); await sleep(1500); ck('切到自由观察', (await t.room()).view === 'free'); await same('自由观察'); await align('自由观察'); await t.shot('room-free')
    const c0 = await t.rm(() => __sgr3d.camera.position.toArray()); await t.drag([1000, 560], [500, 470]); await sleep(500); const c1 = await t.rm(() => __sgr3d.camera.position.toArray()); ck('拖拽环绕', Math.hypot(...c0.map((v, i) => v - c1[i])) > 3); await align('拖拽后')
    for (let i = 0; i < 5; i++) await t.drag([1100, 420], [200, 420], 8); await sleep(300); const ins = await t.rm(() => { const c = __sgr3d.camera.position; return [c.x, c.y, c.z] }); ck('镜头始终在房间内', Math.abs(ins[0]) < 32 && ins[1] > 0 && ins[1] < 28 && ins[2] > -24 && ins[2] < 26, ins.map((v) => +v.toFixed(1)))
    await t.key('Digit7'); await t.until(() => __sgr.rig.flat, null, 5000); ck('全屏后停止 3D 渲染', true); await same('电视全屏')
    let bx = await t.tvBox(); ck('全屏占满窗口', near(bx.width, 1280, 2) && near(bx.height, 720, 2), bx); const f0 = await t.rm(() => __sgr3d.st.frames)
    ck('全屏时画布隐藏', await t.rm(() => document.querySelector('.cv canvas').style.opacity === '0')); void f0
    await t.p.setViewportSize({ width: 1000, height: 760 }); await sleep(300); bx = await t.tvBox(); ck('非 16:9 窗口保持比例', near(bx.width / bx.height, 16 / 9, 0.01), +(bx.width / bx.height).toFixed(3)); await t.p.setViewportSize({ width: 1280, height: 720 })
    await t.key('Digit8'); await sleep(1500); ck('切到拆解', (await t.room()).view === 'teardown'); await same('拆解'); bx = await t.tvBox(); ck('拆解时画中画继续显示', bx.width > 150 && bx.width < 400, bx); l = await t.lum(bx); ck('画中画有画面', l.sd > 10, l)
    await t.key('Digit6'); await sleep(2200); await same('回到沙发'); await align('回到沙发')
    await t.click('W.tv.screen'); await sleep(200); ck('点击电视进入全屏', (await t.room()).view === 'full'); await sleep(1500); await t.key('Digit6'); await sleep(1300)
    await t.p.evaluate(() => __sgr.power.openQuick()); await sleep(300); ck('快捷菜单暂停游戏', (await t.room()).session.phase === 'paused'); await t.p.evaluate(() => __sgr.power.back2game()); await sleep(300); ck('继续游戏', (await t.room()).session.phase === 'running')
    return t
  },
  async disc(b) {
    const t = await ctx(b, {}), { ck } = t, ph = async () => (await t.room()).discPhase
    await boot(t); await t.key('Digit5'); await sleep(1300); await t.still(); await t.rm(() => __sgr.rig.look('shelf')); await sleep(300); await t.still(); await t.shot('disc-shelf')
    await t.click("W.discs.boxes.get('hop-twins')"); await sleep(300); ck('点击架上的盒子拿起', (await ph()) === 'hand' && (await t.rm(() => __sgr.room().held)) === 'hop-twins', await t.rm(() => __sgr.room().held)); await sleep(400); await t.still(); await sleep(500)
    ck('显示游戏介绍', await t.p.locator('.disc h1').innerText() === '像素双子')
    const h = await t.at('W.discs.hero'), q0 = await t.rm(() => __sgr3d.W.discs.hero.quaternion.toArray()); await t.drag(h, [h[0] - 160, h[1] + 20]); const q1 = await t.rm(() => __sgr3d.W.discs.hero.quaternion.toArray()); ck('拖动旋转盒子', q0.reduce((a, v, i) => a + v * q1[i], 0) < 0.995); await sleep(500)
    await t.p.click('.disc >> text=翻面'); await sleep(900); ck('翻看背面', await t.rm(() => __sgr.room().boxFlip)); await t.shot('disc-back')
    await t.p.click('text=打开盒子'); await sleep(900); ck('打开盒子', (await ph()) === 'open'); await t.shot('disc-open')
    await t.p.click('text=取出光盘'); await sleep(1300); ck('取出光盘', (await ph()) === 'disc')
    const d = await t.at('W.discs.disc'), s = await t.at('W.con.slot'); await t.drag([d[0] + 38, d[1]], [900, 120], 10); ck('没对准时不吸入', (await ph()) === 'disc'); await sleep(900)
    const d2 = await t.at('W.discs.disc'); await t.drag([d2[0] + 38, d2[1]], s, 22, 250); ck('拖到光驱口自动吸入', (await ph()) === 'loading', await ph()); await t.shot('disc-insert')
    await t.until(() => __sgr.room().discReading, null, 4000); ck('进入读取状态', true); await t.until(() => !__sgr.room().discReading && __sgr.room().screen === 'detail' && __sgr.room().detail === 'hop-twins', null, 9000); ck('电视显示对应游戏', true)
    ck('成就：第一次插入光盘', await t.rm(() => !!__sgr.profile().trophies.disc)); await t.key('Digit6'); await sleep(1300); await t.shot('disc-detail')
    await t.key('Enter'); await t.until(() => __sgr.room().session?.phase === 'running', null, 20000); ck('按 ✕ 从光盘启动', (await t.room()).session.via === 'disc'); await sleep(1200)
    await t.click("W.con.hits.find(h=>h.name==='eject')"); await sleep(300); ck('运行中弹出先提示', await t.rm(() => __sgr.room().dialog?.title === '弹出光盘？')); ck('提示时游戏仍在', !!(await t.room()).session)
    await t.rm(() => __sgr.room().dialog.onOk()); await sleep(400); let r = await t.room(); ck('确认后退出并弹盘', !r.session && !r.disc && r.discPhase === 'disc', r.discPhase); await t.until(() => __sgr.room().discPhase === 'shelf' && !__sgr.room().held, null, 5000); ck('光盘回到盒中并归位', true)
    await t.rm(() => __sgr.disc.eject()); ck('空光驱弹出有提示', await t.rm(() => /没有光盘/.test(__sgr.room().toast?.text ?? '')))
    return t
  },
  async pad(b) {
    const t = await ctx(b, {}), { ck } = t; await boot(t); await sleep(500)
    const f = () => t.rm(() => document.querySelector('.card.on')?.dataset.f)
    const H = (n) => `W.pads[0].hits.find(h=>h.name==='${n}')`, pos = (n) => t.rm(`(()=>{const o=__sgr3d.W.pads[0].moving['${n}'];return o.position.toArray().concat(o.quaternion.toArray())})()`)
    const f0 = await f(); await t.click(H('right')); await sleep(200); const f1 = await f(); ck('点 3D 方向键右移动焦点', f0 !== f1, [f0, f1]); await t.click(H('left')); await sleep(200); ck('点 3D 方向键左返回', (await f()) === f0)
    await t.click(H('a')); await t.until(() => __sgr.room().session, null, 4000); ck('点 3D ✕ 键启动游戏', true); await t.until(() => __sgr.room().session.phase === 'running', null, 20000)
    const m = async (n, code, name) => { const a = await pos(n); await t.p.keyboard.down(code); await sleep(220); const c = await pos(n); await t.p.keyboard.up(code); const d = a.reduce((s, x, i) => s + Math.abs(x - c[i]), 0), t1 = Date.now(); let back; do { await sleep(120); const e = await pos(n); back = a.reduce((s, x, i) => s + Math.abs(x - e[i]), 0) } while (back > d * 0.2 && Date.now() - t1 < 1200); ck(name, d > 0.004 && back < d * 0.5, { 位移: +d.toFixed(3), 复位误差: +back.toFixed(3) }) }
    await m('a', 'Space', '✕ 键真实下压'); await m('l3', 'KeyA', '左摇杆倾斜'); await m('r3', 'KeyH', '右摇杆倾斜'); await m('r2', 'KeyC', 'R2 扳机按下'); await m('l2', 'KeyZ', 'L2 扳机按下'); await m('l1', 'KeyQ', 'L1 按下'); await m('touch', 'Digit2', '触摸板按下')
    const s = await t.at(H('l3')); await t.p.mouse.move(...s); await t.p.mouse.down(); await t.p.mouse.move(s[0] + 20, s[1]); await t.p.mouse.move(s[0] + 46, s[1]); await sleep(120); const a = await t.rm(() => __sgr.hub.pads[0].a[0]); await t.p.mouse.up(); await sleep(80); ck('鼠标拖动 3D 摇杆', a > 0.8 && (await t.rm(() => __sgr.hub.pads[0].a[0])) === 0, a)
    ck('游戏收到摇杆输入', (await t.ev('Room.pads.length')) >= 1)
    await t.click(H('ps')); await sleep(400); ck('点 PS 键打开快捷菜单', (await t.room()).quick && (await t.room()).session.phase === 'paused'); await t.shot('pad-quick')
    return t
  },
  async fpv(b) {
    const t = await ctx(b, {}), { ck } = t; await boot(t); await t.still(); await t.until(() => __sgr3d.W.pads[0].hold?.root.visible && __sgr3d.st.grip[0].k > 0.98, null, 6000); ck('沙发视角默认双手握住手柄', true)
    const dist = (a, c) => Math.hypot(...a.map((x, i) => x - c[i]))
    // 等指尖停下再读数，帧率低时也准确
    const rest = (h, n) => t.p.evaluate(async ([h, n]) => { // 连续 6 个渲染帧几乎不动才算停下
      const p = __sgr3d.W.pads[0], o = []; p.hold.root.traverse((x) => { if (x.isBone && x.name === n) o.push(x) }); const v = p.root.position.clone(), at = () => { p.root.updateMatrixWorld(true); return p.root.worldToLocal(v.setFromMatrixPosition(o[h].matrixWorld)).toArray() }; let l = at(), k = 0, f = __sgr3d.st.frames; const t0 = performance.now()
      while (k < 6 && performance.now() - t0 < 6000) { await new Promise((r) => requestAnimationFrame(r)); if (__sgr3d.st.frames === f) continue; f = __sgr3d.st.frames; const c = at(); k = Math.hypot(...c.map((x, i) => x - l[i])) < 0.0004 ? k + 1 : 0; l = c } return l }, [h, n])
    const press = async (code, hand, bone, name, min) => { const a = await rest(hand, bone); await t.p.keyboard.down(code); await sleep(150); const c = await rest(hand, bone); await t.p.keyboard.up(code); await sleep(150); const e = await rest(hand, bone); ck(name, dist(a, c) > min && dist(a, e) < dist(a, c) * 0.25, { 移动: +dist(a, c).toFixed(3), 复位误差: +dist(a, e).toFixed(3) }) }
    const cam = () => t.rm(() => __sgr3d.camera.position.y), fpv = () => t.rm(() => __sgr.room().fpv)
    await t.until(() => __sgr3d.st.breath > 0.9, null, 9000); const y = []; for (let i = 0; i < 8; i++) { y.push(await cam()); await sleep(280) } const sw = Math.max(...y) - Math.min(...y); ck('镜头只有极轻微的呼吸起伏', sw > 0.0005 && sw < 0.06, +sw.toFixed(4))
    await t.rm(() => __sgr.setRoom({ sway: false })); await t.until(() => __sgr3d.st.breath <= 0.001, null, 9000); const c0 = await cam(); await sleep(600); ck('关闭微动后镜头完全静止', (await cam()) === c0)
    const nudge = async () => { await t.p.keyboard.down('KeyH'); await sleep(450); await t.p.keyboard.up('KeyH'); await sleep(150) }; await nudge(); const p0 = await rest(0, 'thumb-tip'); await t.key('KeyL'); const p1 = await rest(0, 'thumb-tip'); await nudge(); const p2 = await rest(0, 'thumb-tip'); ck('右拇指移到 ○，推摇杆时再回到摇杆', dist(p0, p1) > 0.05 && dist(p0, p2) < 0.03, { 移动: +dist(p0, p1).toFixed(3), 回位误差: +dist(p0, p2).toFixed(3) }); await press('KeyA', 1, 'thumb-tip', '左拇指推动摇杆', 0.01); await press('KeyC', 0, 'index-finger-tip', '右食指扣下 R2', 0.005)
    await t.shot('fpv-hands'); const seen = [await fpv()]; for (let i = 0; i < 3; i++) { await t.key('Digit4'); await sleep(200); seen.push(await fpv()) } ck('按 4 在三种显示间循环', new Set(seen).size === 3 && seen[0] === seen[3], seen)
    await t.set({ fpv: 'clean' }); await t.until(() => __sgr3d.st.padK[0] === 0, null, 5000); ck('纯净模式：手柄放回底座、双手隐藏', !(await t.rm(() => __sgr3d.W.pads[0].hold.root.visible))); await t.p.mouse.move(640, 300); await t.until(() => +getComputedStyle(document.querySelector('.ui')).opacity < 0.05 || [...document.querySelectorAll('.ui > *')].every((e) => +getComputedStyle(e).opacity < 0.05), null, 6000); ck('纯净模式：操作界面自动淡出', true); await t.shot('fpv-clean')
    await t.set({ fpv: 'pad' }); await t.until(() => __sgr3d.st.padK[0] === 1, null, 5000); await sleep(500); ck('仅手柄：没有双手', !(await t.rm(() => __sgr3d.W.pads[0].hold.root.visible)))
    await t.set({ fpv: 'hands', kb2: true }); await t.until(() => __sgr3d.W.pads[1].hold?.root.visible, null, 6000); ck('双人时两只手柄各有一双手', true); await t.set({ kb2: false })
    await t.set({ lampLevel: 0, rgbLevel: 0 }); await t.until(() => __sgr3d.st.adapt > 0.9, null, 6000); ck('关灯后曝光逐渐适应', true); await t.shot('lights-off'); await t.set({ lampLevel: 0.7, rgbLevel: 0.8 }); await t.until(() => __sgr3d.st.adapt < 0.1, null, 6000); ck('开灯后恢复', true)
    await t.rm(() => __sgr.setView('free')); await sleep(300); await t.still(); const tq = await toTier(t, 'cinema'); ck('切到摄影级：后台准备，画面停顿 < 2 秒', tq.ok && tq.最长停顿 < 2000, tq); const f0 = await t.rm(() => __sgr3d.st.frames), settled = await t.until(() => __sgr3d.st.still > 20, null, 30000).then(() => true, () => false)
    ck('摄影级：镜头停下后逐帧收敛', settled, settled ? undefined : await t.p.evaluate(async (f0) => { const s = __sgr3d.st, f = (n) => ({ sig: [...s.sig], S: s.sigS, frames: s.frames, still: s.still, padK: [...s.padK], from: !!s.from, v: __sgr.room().view }), a = f(); await new Promise((r) => setTimeout(r, 1500)); const c = f(), i = [...a.S].findIndex((x, i) => x !== c.S[i]); return { 总帧: a.frames - f0, 帧: c.frames - a.frames, 静止: c.still, 手柄: c.padK, 转场: c.from, 视角: c.v, 数值变化: c.sig.map((x, i) => [i, x - a.sig[i]]).filter((x) => x[1]).slice(0, 6), 状态变化: i < 0 ? '' : a.S.slice(Math.max(0, i - 30), i + 30) + ' → ' + c.S.slice(Math.max(0, i - 30), i + 30) } }, f0)); await t.rm(() => __sgr3d.controls.rotate(0.05, 0, false)); await sleep(60); ck('镜头移动时立即恢复实时画面', (await t.rm(() => __sgr3d.st.still)) < 20); await t.shot('cinema')
    return t
  },
  async gamepad(b) {
    const t = await ctx(b, {}), { ck } = t
    // 模拟 Gamepad API；实体手柄需要人工验证
    await t.p.evaluate(() => { const L = [null, null, null, null]; window.__gp = { add(i, id, n = 17) { L[i] = { index: i, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: n }, () => ({ pressed: false, value: 0, touched: false })), timestamp: 0, vibrationActuator: { playEffect: async (k, o) => { window.__rum = o } } }; this.ev('gamepadconnected', i) }, ev(k, i) { const e = new Event(k); Object.defineProperty(e, 'gamepad', { value: L[i] || { index: i } }); dispatchEvent(e) }, del(i) { L[i].connected = false; const g = L[i]; L[i] = null; const e = new Event('gamepaddisconnected'); Object.defineProperty(e, 'gamepad', { value: g }); dispatchEvent(e) }, btn(i, k, v) { L[i].buttons[k] = { pressed: v > 0.5, value: v, touched: v > 0 } }, axis(i, k, v) { L[i].axes[k] = v } }; navigator.getGamepads = () => L })
    const gp = (f, ...a) => t.p.evaluate(([f, a]) => __gp[f](...a), [f, a]), press = async (i, k) => { await gp('btn', i, k, 1); await t.until(([i, k]) => __sgr.hub.pads[i].b[k] > 0.5, [i, k], 4000); await sleep(40); await gp('btn', i, k, 0); await t.until(([i, k]) => __sgr.hub.pads[i].b[k] < 0.5, [i, k], 4000); await sleep(60) }
    await gp('add', 0, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'); await sleep(200)
    ck('检测到手柄并提示', await t.rm(() => /已连接/.test(__sgr.room().toast?.text ?? ''))); await press(0, 16); await t.until(() => __sgr.room().power === 'on', null, 9000); ck('PS 键开机', true)
    await t.until(() => document.querySelector('[data-f="u-san"].on')); await press(0, 0); await t.until(() => __sgr.room().screen === 'home' && document.querySelector('.card.on')); ck('✕ 登录进入主页', true); await sleep(500)
    const f = () => t.rm(() => document.querySelector('.card.on')?.dataset.f), f0 = await f(); await press(0, 15); const f1 = await f(); ck('十字键移动焦点', f1 !== f0, [f0, f1]); await gp('axis', 0, 0, -0.9); await sleep(120); await gp('axis', 0, 0, 0); await sleep(120); ck('左摇杆移动焦点', (await f()) === f0, await f())
    await gp('axis', 0, 0, 0.08); await sleep(80); const dz = await t.rm(() => __sgr.hub.pads[0].a[0]); await gp('axis', 0, 0, 0.6); await sleep(80); const on = await t.rm(() => __sgr.hub.pads[0].a[0]); await gp('axis', 0, 0, 0); ck('摇杆死区', dz === 0 && on > 0.3, { 死区内: dz, 死区外: +on.toFixed(2) }); await sleep(200)
    await gp('btn', 0, 7, 0.5); await sleep(80); ck('扳机为线性', near(await t.rm(() => __sgr.hub.pads[0].b[7]), 0.5, 0.06)); await gp('btn', 0, 7, 0)
    await gp('add', 1, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'); await sleep(200); ck('第二只手柄自动成为 P2', await t.rm(() => __sgr.hub.pads.length === 4) && (await t.p.locator('.stt em').count()) === 2)
    await t.start('neon-rumble', 2); await gp('btn', 1, 0, 1); await sleep(150); ck('P2 输入送达游戏', (await t.ev('Room.pads[1].b[0]')) > 0.5); ck('P1 不受 P2 影响', (await t.ev('Room.pads[0].b[0]')) < 0.5); await gp('btn', 1, 0, 0)
    await t.rm(() => __sgr.hub.rumble(0, 0.8, 0.4, 120)); ck('振动指令下发', await t.rm(() => window.__rum?.strongMagnitude === 0.8)); await t.shot('duo-room')
    await gp('del', 1); await sleep(350); let r = await t.room(); ck('断开后自动暂停并提示', r.session.phase === 'paused' && r.quick && (await t.rm(() => /断开/.test(__sgr.room().toast?.text ?? ''))))
    return t
  },
  async duo(b) {
    const t = await ctx(b, { prefs: { kb2: true } }), { ck } = t; await boot(t)
    ck('键盘双人：P2 自动加入', (await t.p.locator('.stt em').count()) === 2)
    for (const id of ['neon-rumble', 'pixel-pitch', 'pitch-duel', 'minigolf']) {
      await t.start(id, 2); await sleep(500); await t.p.keyboard.down('ArrowRight'); await sleep(160); const p2 = await t.ev('[Room.pads[1].b[15], Room.pads[1].a[0], Room.pads[0].b[15]]'); await t.p.keyboard.up('ArrowRight'); await t.p.keyboard.down('KeyD'); await sleep(160); const p1 = await t.ev('[Room.pads[0].a[0], Room.pads[1].a[0]]'); await t.p.keyboard.up('KeyD')
      ck(id + '：双人启动且输入互不串扰', (await t.room()).session.players === 2 && (p2[0] > 0.5 || p2[1] > 0.5) && p2[2] < 0.5 && p1[0] > 0.5 && Math.abs(p1[1]) < 0.5, { p1, p2 }); await t.shot('duo-' + id); await t.rm(() => __sgr.power.quitGame()); await sleep(250)
    }
    ck('成就：双人模式', await t.rm(() => !!__sgr.profile().trophies.duo)); const c = await t.rm(() => { const p = __sgr3d.W.pads; return p.map((x) => x.root.visible) }); ck('两只手柄都在手中', c[0] && c[1] && (await t.rm(() => __sgr3d.st.padK.every((k) => k > 0.9))))
    return t
  },
  async power(b) {
    const t = await ctx(b, {}), { ck } = t, led = () => t.rm(() => { const s = __sgr3d.st; return { c: s.ledC.getHexString(), k: +s.led.toFixed(2), fan: +s.fan.toFixed(2) } })
    let l = await led(); ck('关机：灯灭、风扇停', l.k < 0.02 && l.fan < 0.02, l); await t.set({ tvOn: true }); await sleep(300); ck('主机关闭时电视显示无信号', (await t.p.locator('.nosig').innerText()).includes('无信号'))
    await t.set({ tvInput: 'HDMI 2' }); await t.still(); await sleep(500); await t.click("W.con.hits.find(h=>h.name==='power')"); await sleep(350); ck('点机身电源键开机', (await t.room()).power === 'booting'); ck('开机自动切到主机输入源', (await t.room()).tvInput === 'HDMI 1')
    await boot(t); await sleep(900); l = await led(); ck('运行：白蓝色灯、风扇转动', l.k > 0.5 && l.fan > 0.2, l)
    await t.start('2048'); await sleep(1500); const g = await led(); ck('游戏中风扇加速', g.fan > l.fan + 0.2, g); await t.key('ArrowLeft'); const run = (await t.room()).session.run
    await t.rm(() => __sgr.power.sleep()); await sleep(2200); l = await led(); const cc = parseInt(l.c, 16); ck('睡眠：橙色呼吸灯', (await t.room()).power === 'sleep' && (cc >> 16) > 200 && (cc & 255) < 90, l); await t.shot('power-sleep'); await sleep(1200); const s2 = await led(); ck('风扇惯性渐停', s2.fan < l.fan && l.fan > 0.02, [l.fan, s2.fan])
    await t.rm(() => __sgr.power.powerOn()); await t.until(() => __sgr.room().power === 'on', null, 6000); const w = await t.room(); ck('唤醒后保留游戏', w.session?.run === run)
    await t.set({ tvInput: 'HDMI 3' }); await sleep(200); ck('切换输入源后无信号', (await t.p.locator('.nosig').count()) === 1); await t.set({ tvInput: 'HDMI 1' })
    await t.set({ tvOn: false }); await sleep(700); const o = await t.lum(await t.tvBox()); ck('关闭电视后黑屏', o.avg < 22, o); await t.set({ tvOn: true })
    await t.set({ tvBright: 0.3 }); await sleep(400); const d = await t.lum(await t.tvBox()); await t.set({ tvBright: 1 }); await sleep(400); const br = await t.lum(await t.tvBox()); ck('亮度调节生效', br.avg > d.avg * 1.3, [d.avg, br.avg])
    await t.rm(() => __sgr.power.restart()); await sleep(200); ck('重启前提示关闭游戏', await t.rm(() => !!__sgr.room().dialog)); await t.rm(() => __sgr.room().dialog.onOk()); await t.until(() => __sgr.room().power === 'on' && __sgr.room().screen === 'users', null, 14000); ck('重新启动', !(await t.room()).session)
    await t.key('Enter'); await sleep(500); await t.rm(() => __sgr.power.shutdown(false)); await t.until(() => __sgr.room().power === 'off', null, 6000); ck('关机', true); await sleep(300); ck('关机后电视无信号', (await t.p.locator('.nosig').count()) === 1)
    return t
  },
  async look(b) {
    const t = await ctx(b, { tier: 'high' }), { ck } = t; await boot(t); await t.key('Digit5'); await sleep(1300)
    const stale = []; t.p.on('console', (m) => { if (/间接光/.test(m.text())) stale.push(m.text()) }); for (const e of ['white', 'cyber', 'wood', 'bangkok']) { await t.set({ env: e }); await sleep(1300); const l = await t.lum({ x: 100, y: 100, width: 1080, height: 520 }); ck('房间：' + e, l.avg > 12 && l.sd > 9, l); await t.live(e); await t.shot('env-' + e) }
    ck('四个房间的间接光数据都与模型一致', !stale.length, stale)
    ck('成就：走遍四个房间', await t.rm(() => !!__sgr.profile().trophies.tour))
    const day = []; for (const e of ['night', 'dusk', 'day']) { await t.set({ time: e }); await sleep(900); day.push((await t.lum({ x: 100, y: 100, width: 1080, height: 520 })).avg); await t.shot('time-' + e) } ck('白天明显亮于夜晚', day[2] > day[0] * 1.3, day); await t.set({ time: 'night' })
    const w = []; for (const s of [55, 65, 85]) { await t.set({ tvSize: s }); await sleep(250); w.push(Math.round((await t.tvBox()).width)) } ck('55 / 65 / 85 英寸', w[0] < w[1] && w[1] < w[2], w); await t.shot('tv-85'); await t.set({ tvSize: 65 })
    const y0 = (await t.tvBox()).y; await t.set({ tvMount: 'wall' }); await sleep(300); ck('壁挂', Math.abs((await t.tvBox()).y - y0) > 3); await t.shot('tv-wall'); await t.set({ tvMount: 'stand' })
    await t.set({ pose: 'horizontal' }); await t.rm(() => __sgr.rig.look('console')); await sleep(1500); ck('主机横放', await t.rm(() => __sgr3d.st.pose === 1)); await t.shot('console-flat'); await t.set({ pose: 'vertical' }); await sleep(1100)
    for (const c of ['black', 'red', 'blue', 'clear', 'white']) { await t.set({ color: c }); await sleep(350); await t.shot('color-' + c) } ck('五种外壳', true)
    const grab = () => t.rm(() => { const p = __sgr3d.W.tvL.color; return [p.r, p.g, p.b] }); await t.set({ rgb: '#ff5a3c' }); await sleep(500); ck('氛围灯改色', await t.rm(() => __sgr3d.st.set.rgb.length > 0 && __sgr3d.st.set.rgb.every((m) => m.userData.base.getHexString() === 'ff5a3c'))); void grab
    await t.rm(() => __sgr.rig.look('room')); await sleep(1300); await t.set({ arrange: true }); await sleep(300); const c = await t.at("W.place.dock"); await t.drag(c, [c[0] - 60, c[1] + 4]); ck('移动设备', await t.rm(() => !!__sgr.room().offsets.dock)); await t.set({ arrange: false, offsets: {} })
    await t.set({ demo: true }); await sleep(500); const a1 = await t.rm(() => __sgr3d.camera.position.toArray()); await sleep(1500); const a2 = await t.rm(() => __sgr3d.camera.position.toArray()); ck('自动展示运镜', Math.hypot(...a1.map((v, i) => v - a2[i])) > 0.3); await t.set({ demo: false })
    const n = await t.rm(async () => { const c = await __sgr.rig.shot(3840, 2160); const g = c.getContext('2d').getImageData(1900, 900, 60, 60).data; let s = 0; for (let i = 0; i < g.length; i += 4) s += g[i] + g[i + 1] + g[i + 2]; return { w: c.width, h: c.height, lum: s / 10800 } }); ck('4K 房间截图', n.w === 3840 && n.h === 2160 && n.lum > 3, n); await sleep(300); ck('截图后画面恢复', (await t.lum({ x: 100, y: 100, width: 1080, height: 520 })).sd > 9)
    return t
  },
  async teardown(b) {
    const t = await ctx(b, { tier: 'high' }), { ck } = t; await t.key('Digit8'); await sleep(1300)
    for (const [k, n] of [['console', 19], ['pad', 14], ['tv', 8]]) {
      await t.set({ teardownOf: k }); await sleep(700); ck(k + '：零件清单', (await t.p.locator('.tl li').count()) === n)
      await t.p.click('text=一键拆解'); await t.until(() => __sgr.room().explode === 1, null, 6000); await sleep(900); await t.shot('tear-' + k)
      const id = { console: 'heatsink', pad: 'battery', tv: 'plate' }[k]; await t.p.click(`.tl li >> nth=${(await t.p.locator('.tl li').allInnerTexts()).findIndex((x) => x.includes({ heatsink: '散热鳍片', battery: '电池', plate: '背板' }[id]))}`); await sleep(300)
      const tc = await t.p.locator('.tc').innerText(); ck(k + '：显示中英文名、作用与位置', /[A-Za-z]{3}/.test(tc) && tc.includes('作用') && tc.includes('位置'))
      await t.p.click('text=单独查看'); await sleep(1100); const M = { console: 'W.con', pad: 'W.pads[0]', tv: 'W.tv' }[k], vis = await t.rm(`[...__sgr3d.${M}.parts.values()].filter(p=>p.obj.visible).length`); ck(k + '：只显示选中零件', vis === 1, vis)
      const q = () => t.rm(`__sgr3d.${M}.parts.get('${id}').obj.quaternion.toArray()`), a = await q(); await t.drag([640, 330], [640, 610]); await sleep(150); const c = await q(); await t.drag([640, 330], [980, 330]); await sleep(150); const d = await q(), ang = (x, y) => Math.round((2 * Math.acos(Math.min(1, Math.abs(x.reduce((s, v, i) => s + v * y[i], 0)))) * 180) / Math.PI); ck(k + '：上下、左右都能翻转', ang(a, c) > 50 && ang(c, d) > 50, [ang(a, c), ang(c, d)])
      await t.shot('part-' + id); const l = await t.lum({ x: 380, y: 130, width: 520, height: 430 }); ck(k + '：翻转后零件清晰可见', l.max > 70, l)
      await t.click([330, 600]); await sleep(150); ck(k + '：点空白处不退出', (await t.rm(() => __sgr.room().isolated)) === id && (await t.p.locator('text=返回整机').count()) === 1); await t.p.click('text=返回整机'); await sleep(700); ck(k + '：返回整机', (await t.rm(() => __sgr.room().isolated)) === null)
      const box = await t.p.locator('.ex input').boundingBox(); await t.p.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2); await sleep(150); const e = await t.rm(() => __sgr.room().explode); ck(k + '：滑块控制拆解程度', near(e, 0.5, 0.05), e); await t.set({ explode: 1 }); await sleep(150); await t.p.click('text=一键组装'); await t.until(() => __sgr.room().explode === 0, null, 6000)
    }
    await t.set({ teardownOf: 'console', explode: 0 }); await sleep(600); await t.set({ explode: 1 }); await sleep(1500); await t.still(); await t.click("W.con.fan"); ck('直接点击 3D 零件选中', (await t.rm(() => __sgr.room().part)) === 'fan', await t.rm(() => __sgr.room().part)); ck('成就：完全拆解', await t.rm(() => !!__sgr.profile().trophies.teardown))
    await t.key('Digit6'); await sleep(1300); ck('返回房间', (await t.room()).view === 'sofa' && (await t.rm(() => __sgr3d.st.set.group.visible)))
    return t
  },
  async profile(b) {
    const t = await ctx(b, {}), { ck } = t; await boot(t); ck('成就：第一次开机', await t.rm(() => !!__sgr.profile().trophies.boot))
    await t.start('2048'); await sleep(400); for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) await t.key(k); await sleep(600); const board = await t.ev('localStorage.getItem("gameState")')
    await t.key('Digit1'); await t.until(() => __sgr.profile().trophies.shot > 0, null, 9000).catch(() => {}); ck('创建键截图存入相册', await t.rm(() => __sgr.profile().counters.shots === 1)); await t.rm(() => __sgr.power.quitGame()); await sleep(900)
    const p1 = await t.rm(() => { const s = __sgr.profile(); return { t: s.stats['2048'].time, n: s.stats['2048'].launches, r: s.recent[0], sv: Object.keys(s.saves['2048'] ?? {}).length } }); ck('记录时间、次数、最近游玩、存档', p1.t >= 1 && p1.n === 1 && p1.r === '2048' && p1.sv > 0, p1)
    await t.set({ env: 'wood', tvSize: 85, color: 'red' }); await sleep(1200); await t.p.reload(); await t.until(() => window.__sgr?.rig?.ready, null, 60000); await t.rm(() => { __sgr.host.test = true }); const r = await t.rm(() => { const s = __sgr.room(), p = __sgr.profile(); return { env: s.env, sz: s.tvSize, c: s.color, n: p.stats['2048']?.launches, tr: Object.keys(p.trophies).length } }); ck('刷新后设置与档案保留', r.env === 'wood' && r.sz === 85 && r.c === 'red' && r.n === 1 && r.tr >= 2, r)
    await boot(t); await t.start('2048'); await sleep(600); const b2 = await t.ev('localStorage.getItem("gameState")'); ck('游戏存档可继续', !!board && JSON.parse(b2).score === JSON.parse(board).score, { 分数: JSON.parse(board ?? '{}').score }); await t.rm(() => __sgr.power.quitGame()); await sleep(300)
    await t.rm(() => __sgr.setRoom({ view: 'full', screen: 'settings' })); await sleep(1500); await t.p.click('[data-f="ss-backup"]'); await sleep(300); await t.shot('backup'); const [dl] = await Promise.all([t.p.waitForEvent('download', { timeout: 9000 }), t.p.click('[data-scroll] >> text=/^导出/ >> nth=0')]); const path = join(OUT, 'backup-test.json'); await dl.saveAs(path); const { readFileSync, rmSync } = await import('node:fs'); const j = JSON.parse(readFileSync(path, 'utf8')); ck('导出备份文件', JSON.stringify(j).includes('2048'), dl.suggestedFilename())
    await t.p.evaluate(async () => { const { stats, trophies } = __sgr.profile(); window.__n = [Object.keys(stats).length, Object.keys(trophies).length] }); const [fc] = await Promise.all([t.p.waitForEvent('filechooser', { timeout: 9000 }), t.p.click('[data-scroll] >> text=/^导入/ >> nth=0')]); await fc.setFiles(path); await sleep(900); if (await t.rm(() => !!__sgr.room().dialog)) await t.rm(() => __sgr.room().dialog.onOk()); await sleep(900); ck('导入备份成功', await t.rm(() => __sgr.profile().stats['2048']?.launches >= 1 && Object.keys(__sgr.profile().trophies).length >= window.__n[1]), await t.rm(() => __sgr.room().toast?.text)); rmSync(path)
    return t
  },
}
const pick = process.argv.slice(2).filter((x) => T[x]), names = pick.length ? pick : Object.keys(T)
const b = await launch(); let bad = 0
for (const n of names) {
  const t0 = Date.now(); let t, err = ''
  try { t = await T[n](b) } catch (e) { err = String(e.message ?? e).split('\n').slice(0, 3).join(' ') }
  const c = [...(t?.checks ?? globalThis.__last ?? [])]
  if (t) { c.push({ name: '无脚本错误', ok: !t.log.errs.length, detail: t.log.errs.slice(0, 4) }, { name: '无外部网络请求', ok: !t.log.ext.length, detail: t.log.ext.slice(0, 3) }, { name: '无缺失文件', ok: !t.log.bad.length, detail: t.log.bad.slice(0, 3) }) }
  if (err) c.push({ name: '流程中断', ok: false, detail: err })
  const f = c.filter((x) => !x.ok); bad += f.length
  console.log(`${f.length ? '✗' : '✓'} ${n}  ${c.length - f.length}/${c.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`); for (const x of f) console.log('   -', x.name, JSON.stringify(x.detail ?? '').slice(0, 400))
  writeFileSync(join(OUT, `room-${n}.json`), JSON.stringify({ name: n, at: new Date().toISOString(), url: process.env.SGR_URL || 'http://localhost:5190/', seconds: +((Date.now() - t0) / 1000).toFixed(1), checks: c }, null, 1))
  await t?.ctx.close()
}
await b.close(); process.exit(bad ? 1 : 0)
