// 端到端测试：真实 Chrome + 真实鼠标键盘。
//   node tests/e2e.mjs            并行运行全部分组
//   node tests/e2e.mjs wm files   只运行指定分组
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { launch, URL_, M, O, ready } from './lib.mjs'

const S = {}
let page, ctx, errors, pass = 0, fail = 0
const lines = []
const ok = (n, v, extra = '') => { v ? pass++ : fail++; const l = `${v ? 'PASS' : 'FAIL'}  ${n}${v || !extra ? '' : '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra))}`; lines.push(l); console.log(l) }
const step = async (n, f) => { try { const r = await f(); const v = r === undefined ? true : Array.isArray(r) ? r[0] : r; if (!v) await page.screenshot({ path: `tests/shots/fail-${process.argv[3] ?? 'x'}-${fail}.png` }).catch(() => {}); ok(n, v, Array.isArray(r) ? r[1] : '') } catch (e) { ok(n, false, e.message.split('\n').slice(0, 3).join(' | ')); await page.screenshot({ path: `tests/shots/fail-${process.argv[3] ?? 'x'}-${fail}.png` }).catch(() => {}) } }
const wait = (ms) => page.waitForTimeout(ms)
const os = (f, a) => O(page, f, a)
const mac = () => page.evaluate(() => { const { set, ...s } = window.__macverse.layer(1).machine.getState(); return s })
const until = (f, a, t = 8000) => page.waitForFunction(f, a, { timeout: t })
const osUntil = (src, t = 8000) => page.waitForFunction((x) => new Function('s', 'return ' + x)(window.__macverse.layer(1).os.getState()), src, { timeout: t })
const win = (app) => page.locator(`.win[data-app="${app}"]`).last()
const btn = (r, name, exact = true) => r.getByRole('button', { name, exact }).or(r.getByRole('tab', { name, exact })).first()
const drag = async (x, y, x2, y2, n = 12) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: n }); await page.mouse.up(); await wait(120) }
const png = (w = 8, h = 8) => page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#e22'; g.fillRect(0, 0, w, h); return c.toDataURL().split(',')[1] }, [w, h]).then((b) => Buffer.from(b, 'base64'))
const pick = async (click, files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), click()]); await fc.setFiles(files) }

/** 跳过开场，直接进入桌面操作模式 */
async function desktop() {
  await page.goto(URL_); await ready(page)
  await btn(page, '跳过').click(); await wait(700)
  await page.locator('.cta').click()
  await until(() => window.__macverse.layer(1).machine.getState().flat)
  await until(() => !document.querySelector('.welcome'), null, 9000)
}
const openApp = async (app, props) => { await os((s, _, a) => s.open(a[0], a[1] ?? {}), [app, props]); await win(app).waitFor(); await wait(420) }

/* ================= 开场与 3D ================= */
S.intro = async () => {
  await page.goto(URL_); await ready(page); await wait(900)
  await step('开场自动播放', async () => { const a = (await mac()).introT; await wait(500); return (await mac()).introT > a })
  await step('暂停', async () => { await btn(page, '暂停').click(); const a = (await mac()).introT; await wait(500); return (await mac()).introT === a })
  await step('继续', async () => { const a = (await mac()).introT; await btn(page, '继续').click(); await wait(500); return (await mac()).introT > a })
  await step('拖动进度条', async () => { await page.getByLabel('动画进度').fill('30'); await wait(150); const t = (await mac()).introT; return [t >= 30 && t < 31.5, t] })
  await step('重新播放', async () => { await btn(page, '重新播放').click(); await wait(200); const t = (await mac()).introT; return [t < 1.5, t] })
  await step('每个阶段画面都不同且非空', async () => {
    const seen = new Set()
    await btn(page, '暂停').click()
    for (const t of [2, 6, 12, 19, 25, 31, 36, 41]) { await page.getByLabel('动画进度').fill(String(t)); await wait(350); const b = await page.screenshot({ path: `tests/shots/i_${t}.jpg`, type: 'jpeg', quality: 80 }); seen.add(b.length) }
    await btn(page, '继续').click()
    return seen.size === 8
  })
  await step('播放到结尾后出现登录界面', async () => { await page.getByLabel('动画进度').fill('41.5'); await page.locator('.cta').waitFor({ timeout: 6000 }); const m = await mac(); return [!m.intro && m.power === 'login', m.power] })
  await step('重播开场并跳过', async () => { await btn(page, '重播开场').click(); await wait(400); const a = (await mac()).intro; await btn(page, '跳过').click(); await wait(500); return a && !(await mac()).intro })
  await step('点击登录后镜头推进到全屏系统', async () => { await page.locator('.cta').click(); await until(() => window.__macverse.layer(1).machine.getState().flat); const b = await page.locator('.os[data-depth="1"]').boundingBox(); const v = page.viewportSize(); return [Math.abs(b.width - v.width) < 2 && Math.abs(b.height - v.height) < 2, b] })
  await step('首次进入显示 Welcome back, San.', () => page.getByText('Welcome back, San.').first().isVisible())
  await step('ESC 返回 3D 视角', async () => { await until(() => !document.querySelector('.welcome'), null, 9000); await os((s) => s.open('notes')); await wait(500); await page.keyboard.press('Escape'); await wait(1900); const m = await mac(); return [m.mode === 'showcase' && !m.flat, m.mode] })
  await step('切换视角后窗口保留', () => os((s) => s.wins.length === 1 && s.wins[0].app === 'notes'))
  await page.screenshot({ path: 'tests/shots/x_after_esc.jpg', type: 'jpeg', quality: 80 })
  await step('点击 3D 屏幕进入操作模式', async () => { const p = await proj('screen'); await page.mouse.click(p.x, p.y); await until(() => window.__macverse.layer(1).machine.getState().flat); return true })
}
const proj = (what) => page.evaluate((w) => {
  const g = window.__macverse3d, V = g.camera.position.constructor, r = g.gl.domElement.getBoundingClientRect(), v = new V()
  if (w === 'Power') { const o = g.model.parts.get('touchid').obj; let b = null; o.traverse((x) => { if (x.userData.power && !b) b = x }); b.geometry.computeBoundingBox(); b.geometry.boundingBox.getCenter(v); v.y = b.geometry.boundingBox.max.y; b.localToWorld(v) }
  else if (w === 'screen') { g.model.screen.updateWorldMatrix(true, false); g.model.screen.geometry.computeBoundingBox(); g.model.screen.geometry.boundingBox.getCenter(v); g.model.screen.localToWorld(v) }
  else {
    const code = w; let hit = null
    g.scene.traverse((o) => { if (o.isInstancedMesh && o.userData.keys) for (let i = 0; i < o.userData.keys.length; i++) if (window.__keys[o.userData.keys[i]] === code) hit = [o, i] })
    if (!hit) return null
    const M4 = hit[0].matrixWorld.constructor, m = new M4(); hit[0].getMatrixAt(hit[1], m); hit[0].geometry.computeBoundingBox(); hit[0].geometry.boundingBox.getCenter(v); v.y = hit[0].geometry.boundingBox.max.y; v.applyMatrix4(m); hit[0].updateWorldMatrix(true, false); v.applyMatrix4(hit[0].matrixWorld)
  }
  v.project(g.camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }
}, what)

S.hardware = async () => {
  await page.goto(URL_); await ready(page); await btn(page, '跳过').click(); await wait(900)
  await page.evaluate(() => { window.__keys = window.__macverse3d.keys })
  const cam = () => page.evaluate(() => window.__macverse3d.camera.position.toArray())
  const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
  await step('左键拖动旋转', async () => { const a = await cam(); await drag(300, 300, 520, 330); await wait(500); return dist(a, await cam()) > 0.5 })
  await step('滚轮缩放', async () => { const a = await cam(); await page.mouse.move(300, 300); await page.mouse.wheel(0, 500); await wait(600); return dist(a, await cam()) > 0.2 })
  await step('右键平移', async () => { const a = await cam(); await page.mouse.move(300, 300); await page.mouse.down({ button: 'right' }); await page.mouse.move(420, 360, { steps: 8 }); await page.mouse.up({ button: 'right' }); await wait(500); return dist(a, await cam()) > 0.05 })
  await step('双击恢复默认视角', async () => { const far = await cam(); await page.mouse.dblclick(200, 200); await wait(1600); const a = await cam(); await drag(300, 300, 420, 300); await wait(300); await page.mouse.dblclick(200, 200); await wait(1600); return dist(a, await cam()) < 0.1 && dist(a, far) > 0.2 })
  for (const n of ['银色', '午夜色', '深空黑']) await step(`机身颜色：${n}`, async () => { await page.getByRole('radio', { name: n }).click(); return (await page.getByRole('radio', { name: n }).getAttribute('aria-checked')) === 'true' })
  const lights = () => page.evaluate(() => { const c = {}; window.__macverse3d.scene.traverse((o) => { if (!o.isLight) return; let v = o; while (v && v.visible) v = v.parent; if (!v) c[o.type] = (c[o.type] || 0) + 1 }); return JSON.stringify(c) }), seen = new Set([await lights()])
  for (const n of ['白色摄影棚', '现代书桌', '夜晚落地窗', '黑色摄影棚']) await step(`环境：${n}`, async () => { await page.getByRole('radio', { name: n }).click(); await wait(350); seen.add(await lights()); return (await page.getByRole('radio', { name: n }).getAttribute('aria-checked')) === 'true' })
  await step('切换场景时灯的数量不变（否则会重新编译而卡顿）', async () => [seen.size === 1, [...seen]])
  await step('切换场景后屏幕灯仍在且贴合屏幕', async () => { await wait(500); const r = await page.evaluate(() => { const { scene, model } = window.__macverse3d, l = []; scene.traverse((o) => o.isRectAreaLight && l.push(o)); const a = l[0]?.matrixWorld.elements, b = model.screenAnchor.matrixWorld.elements; return { n: l.length, i: l[0]?.intensity, d: a && Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) } }); return [r.n === 1 && r.i > 0 && r.d < 0.01, r] })
  await step('自动环绕', async () => { await btn(page, '自动环绕').click(); const a = await cam(); await wait(900); const r = dist(a, await cam()) > 0.02; await btn(page, '自动环绕').click(); return r })
  await step('自由摄像机 WASD', async () => { await btn(page, '自由摄像机').click(); const a = await cam(); await page.keyboard.down('KeyD'); await wait(500); await page.keyboard.up('KeyD'); const r = dist(a, await cam()) > 0.1; await btn(page, '自由摄像机').click(); await page.mouse.dblclick(200, 200); await wait(1400); return r })
  await step('高清产品图 3840×2160', async () => {
    await btn(page, '截图').click(); const [d] = await Promise.all([page.waitForEvent('download', { timeout: 25000 }), page.locator('.hpop button', { hasText: '主视角' }).click()])
    await d.saveAs('tests/shots/product.png'); const { readFileSync } = await import('node:fs'); const b = readFileSync('tests/shots/product.png'); 
    const lum = await page.evaluate(async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 64, 36); const d = g.getImageData(30, 12, 8, 6).data; let m = 0; for (let k = 0; k < d.length; k += 4) m += d[k] + d[k + 1] + d[k + 2]; return m / (d.length / 4) / 3 }, b.toString('base64'))
    return [b.readUInt32BE(16) === 3840 && b.readUInt32BE(20) === 2160 && lum > 40, { size: b.length, 屏幕亮度: lum }]
  })
  await wait(400)
  // 登录后回到 3D
  await page.locator('.cta').click(); await until(() => window.__macverse.layer(1).machine.getState().flat); await until(() => !document.querySelector('.welcome'), null, 9000)
  await os((s) => s.open('textedit')); await wait(600); await win('textedit').getByLabel('文稿内容').click()
  await page.keyboard.press('Escape'); await wait(1900)
  await btn(page, '视角').click(); await page.locator('.hpop button', { hasText: '俯视' }).click(); await wait(1800)
  const click3 = async (k) => { const p = await proj(k); await page.mouse.click(p.x, p.y); await wait(90) }
  const doc = () => win('textedit').getByLabel('文稿内容').inputValue()
  await step('点击 3D 键帽输入到当前软件', async () => { for (const k of ['KeyH', 'KeyI', 'Digit4', 'Space', 'KeyA', 'KeyB', 'Backspace']) await click3(k); const v = await doc(); return [v === 'hi4 a', v] })
  await step('3D Shift 组合键', async () => { await click3('ShiftLeft'); await click3('KeyZ'); const v = await doc(); return [v === 'hi4 aZ', v] })
  await step('实体键盘输入时 3D 键帽下沉', async () => {
    const y = () => page.evaluate(() => { let r = null; window.__macverse3d.scene.traverse((o) => { if (o.isInstancedMesh && o.userData.keys) for (let i = 0; i < o.userData.keys.length; i++) if (window.__keys[o.userData.keys[i]] === 'KeyG') r = o.instanceMatrix.array[i * 16 + 13] }); return r })
    const a = await y(); await page.keyboard.down('KeyG'); await wait(180); const b = await y(); await page.keyboard.up('KeyG'); return [b < a - 1e-4, [a, b]]
  })
  await step('F1 键帽降低亮度并同步系统', async () => { const a = await os((s) => s.settings.brightness); await click3('F1'); return (await os((s) => s.settings.brightness)) < a })
  await step('更换壁纸后 3D 屏幕同步', async () => { await os((s) => s.conf({ wallpaper: 'aurora' })); await wait(700); await page.screenshot({ path: 'tests/shots/x_top.jpg', type: 'jpeg', quality: 82 }); return (await page.locator('.os[data-depth="1"] .wall img').last().getAttribute('src')).length > 5 })
  await step('合上屏幕进入睡眠', async () => { await page.getByLabel('屏幕开合角度').fill('0'); await until(() => window.__macverse.layer(1).machine.getState().power === 'sleep'); return true })
  await step('打开屏幕恢复原状态', async () => { await page.getByLabel('屏幕开合角度').fill('110'); await until(() => window.__macverse.layer(1).machine.getState().power === 'desktop'); return (await doc()).startsWith('hi4') })
  await wait(900)
  await step('长按 3D 电源键弹出关机界面', async () => { const p = await proj('Power');  await page.mouse.move(p.x, p.y); await page.mouse.down(); await wait(1150); await page.mouse.up(); return (await mac()).powerDialog })
  await step('关机后按电源键重新开机到登录', async () => { await M(page, { powerDialog: false }); await btn(page, '电源').click(); await page.locator('.pwd .btn.pri').evaluate((e) => e.click()); await until(() => window.__macverse.layer(1).machine.getState().power === 'off'); await btn(page, '电源').click(); await until(() => window.__macverse.layer(1).machine.getState().power === 'boot'); await wait(900); await page.screenshot({ path: 'tests/shots/x_boot.jpg', type: 'jpeg', quality: 80 }); await until(() => window.__macverse.layer(1).machine.getState().power === 'login'); return true })
}

S.teardown = async () => {
  await page.goto(URL_); await ready(page); await btn(page, '跳过').click(); await wait(700)
  await btn(page, '内部拆解').click()
  await step('进入拆解模式自动分解', async () => { await until(() => window.__macverse.layer(1).machine.getState().explode === 1); await wait(1700); return true })
  await step('悬停零件时高亮并显示名称', async () => {
    let n = null; for (let y = 200; y < 720 && !n; y += 14) { await page.mouse.move(800, y); await wait(60); n = (await mac()).hovered }
    return [!!n && await page.locator('.hovname').isVisible(), n]
  })
  await step('点击零件显示中英文介绍', async () => { let s = null; for (let y = 200; y < 720 && !s; y += 14) { await page.mouse.click(800, y); await wait(60); s = (await mac()).selected } await wait(400); const t = await page.locator('.pinfo').innerText(); return [/主要功能/.test(t) && /所在位置/.test(t) && /[A-Za-z]{3}/.test(t), t] })
  await step('单独查看并旋转零件', async () => { await btn(page, '单独查看并旋转').click(); await wait(900); const a = await page.screenshot({ clip: { x: 500, y: 200, width: 600, height: 400 } }); await drag(800, 420, 1000, 420); await wait(500); const b = await page.screenshot({ clip: { x: 500, y: 200, width: 600, height: 400 } }); return !a.equals(b) && !!(await mac()).isolated })
  const up = () => page.evaluate(() => { const { model, scene } = window.__macverse3d, id = window.__macverse.layer(1).machine.getState().isolated, e = (scene.updateMatrixWorld(), model.parts.get(id).obj.matrixWorld.elements), n = Math.hypot(e[4], e[5], e[6]); return { up: e[5] / n, side: Math.atan2(e[8], e[0]) } })
  await step('零件上下拖动可翻到背面，继续拖回到正面', async () => { await page.mouse.dblclick(800, 760); await wait(900); const seen = [(await up()).up]; await page.mouse.move(800, 250); await page.mouse.down(); for (let i = 1; i <= 32; i++) { await page.mouse.move(800, 250 + i * 19.7); await wait(25); seen.push((await up()).up) } await wait(400); await page.mouse.up(); const min = Math.min(...seen), end = seen.at(-1); return [seen[0] > 0.99 && min < -0.95 && end > 0.9, { 起点: seen[0], 最低: min, 终点: end }] })
  await step('单独查看时点空白处仍能返回', async () => { await page.mouse.click(420, 760); await wait(200); return (await mac()).selected === (await mac()).isolated && (await btn(page, '返回全部零件').isVisible()) })
  await step('单独查看时自动环绕有效', async () => { const b = btn(page, '自动环绕'); await b.click(); await wait(200); const a = (await up()).side; await wait(900); const c = (await up()).side; await b.click(); return [Math.abs(c - a) > 0.2, [a, c]] })
  await step('全部零件翻转时不穿过地面、不出画', async () => { const bad = [], ids = await page.evaluate(() => [...window.__macverse3d.model.parts.keys()]); for (const id of ids) { await page.evaluate((id) => window.__macverse.layer(1).machine.setState({ selected: id, isolated: id }), id); await wait(650); await page.mouse.move(700, 600); await page.mouse.down(); let low = 9, out = 0; for (let i = 1; i <= 8; i++) { await page.mouse.move(700, 600 - i * 39); await wait(20); const r = await page.evaluate((id) => { const { model, camera, scene } = window.__macverse3d; scene.updateMatrixWorld(); const V = camera.position.constructor, o = model.parts.get(id).obj; let y = 9, n = 0; o.traverse((m) => { if (!m.isMesh || m.isInstancedMesh) return; m.geometry.boundingBox || m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; for (let k = 0; k < 8; k++) { const v = new V(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld); y = Math.min(y, v.y); v.project(camera); n = Math.max(n, Math.abs(v.x), Math.abs(v.y)) } }); return [y, n] }, id); low = Math.min(low, r[0]); out = r[1] } await page.mouse.up(); if (low < 0 || out > 1.02) bad.push([id, +low.toFixed(2), +out.toFixed(2)]) } return [ids.length === 26 && !bad.length, bad] })
  await step('零件背面细节：拆解时显示，合体后隐藏', async () => {
    const count = () => page.evaluate(() => { const { model } = window.__macverse3d, r = {}; for (const [id, p] of model.parts) { let n = 0; p.obj.traverse((o) => { if (o.isMesh && o.userData.back && o.visible) n++ }); r[id] = n } return r })
    const on = await count(); await page.evaluate(() => window.__macverse.layer(1).machine.setState({ selected: null, isolated: null, explode: 0 })); await page.waitForFunction(() => { let n = 0; window.__macverse3d.model.root.traverse((o) => { if (o.userData.back && o.visible) n++ }); return !n }, null, { timeout: 9000 }); const off = await count()
    await page.evaluate(() => window.__macverse.layer(1).machine.setState({ explode: 1, selected: 'fanL', isolated: 'fanL' })); await wait(2200)
    return [Object.entries(on).every(([id, n]) => n > 0 || id === 'screws') && Object.values(off).every((n) => !n), { on, off }] })
  await step('切换到下一个零件', async () => { const a = (await mac()).selected; await btn(page, '下一个零件').click(); return (await mac()).selected !== a })
  await step('返回全部零件', async () => { await btn(page, '返回全部零件').click(); return !(await mac()).isolated })
  await step('隐藏其他零件再全部显示', async () => { await btn(page, '隐藏其他零件').click(); const n = (await mac()).hidden.length; await btn(page, '显示全部零件').click(); return [n > 15 && (await mac()).hidden.length === 0, n] })
  await step('拆解滑杆 0–100%', async () => { await page.getByLabel('拆解进度').fill('40'); await wait(300); return Math.abs((await mac()).explode - 0.4) < 0.01 })
  await step('一键重新组装', async () => { await btn(page, '重新组装').click(); await wait(300); return (await mac()).explode === 0 })
  await step('窗口缩放后画面自适应', async () => { await page.setViewportSize({ width: 900, height: 700 }); await wait(700); const b = await page.locator('canvas[data-engine]').boundingBox(); await page.screenshot({ path: 'tests/shots/x_small.jpg', type: 'jpeg', quality: 80 }); await page.setViewportSize({ width: 1600, height: 900 }); return [Math.round(b.width) === 900 && Math.round(b.height) === 700, b] })
}

/* ================= 窗口与系统 ================= */
S.wm = async () => {
  await desktop()
  const W = (app) => os((s, _, a) => { const w = s.wins.filter((x) => x.app === a).at(-1); return w && { ...w } }, app)
  const box = (app) => win(app).boundingBox()
  await step('Dock 单击启动软件', async () => { await page.locator('[data-dock="notes"]').click(); await win('notes').waitFor(); await wait(500); return true })
  await step('Dock 运行指示', () => page.locator('[data-dock="notes"]').evaluate((e) => !!(e.querySelector('.dk-dot'))))
  await openApp('calculator'); await openApp('textedit')
  await step('拖动窗口', async () => { const a = await box('textedit'); await drag(a.x + a.width / 2, a.y + 14, a.x + a.width / 2 + 90, a.y + 74); const b = await box('textedit'); return [Math.abs(b.x - a.x - 90) < 4 && Math.abs(b.y - a.y - 60) < 4, [a, b]] })
  await step('拖动边角缩放窗口', async () => { const a = await box('textedit'); await drag(a.x + a.width - 2, a.y + a.height - 2, a.x + a.width - 82, a.y + a.height - 62); const b = await box('textedit'); return [Math.abs(a.width - b.width - 80) < 5 && Math.abs(a.height - b.height - 60) < 5, [a, b]] })
  await step('点击后置窗口提到最前', async () => { const id = (await W('notes')).id; const b = await box('notes'); await page.mouse.click(b.x + 20, b.y + b.height - 12); await wait(150); const f = await os((s) => [s.focus, Math.max(...s.wins.map((w) => w.z)) === s.wins.find((w) => w.id === s.focus).z]); return [f[0] === id && f[1], f] })
  await step('拖到左边缘分屏', async () => { const a = await box('notes'); await drag(a.x + 90, a.y + a.height * 0 + 14, 4, 450, 20); await wait(500); return [(await W('notes')).snap === 'left', (await W('notes')).snap] })
  await step('黄色按钮最小化到 Dock', async () => { await win('notes').locator('.l-min').click(); await wait(700); return (await W('notes')).min && !(await win('notes').isVisible()) })
  await step('点击 Dock 恢复窗口', async () => { await page.locator('[data-dock="notes"]').click(); await wait(700); return !(await W('notes')).min && await win('notes').isVisible() })
  await step('绿色按钮全屏与退出', async () => { await win('notes').locator('.l-full').click(); await wait(500); const a = await box('notes'); await win('notes').locator('.l-full').click(); await wait(500); return [a.width >= 1599 && !(await W('notes')).full, a] })
  await step('双击标题栏填满', async () => { const a = await box('textedit'); await os((s) => s.focusWin(s.wins.find((w) => w.app === 'textedit').id)); await wait(200); const b = await box('textedit'); await page.mouse.dblclick(b.x + b.width / 2, b.y + 12); await wait(400); return (await W('textedit')).snap === 'max' || [false, a] })
  await step('红色按钮关闭', async () => { await win('textedit').locator('.l-close').click(); await wait(400); return !(await W('textedit')) })
  await step('快捷键 Ctrl+Alt+→ 分屏', async () => { await page.keyboard.press('Control+Alt+ArrowRight'); await wait(300); return await os((s) => s.wins.find((w) => w.id === s.focus)?.snap === 'right') })
  await step('Alt+` 切换软件', async () => { const a = await os((s) => s.focus); await page.keyboard.down('Alt'); await page.keyboard.press('Backquote'); await wait(200); const v = await os((s) => !!s.switcher); await page.keyboard.up('Alt'); await wait(300); return v && (await os((s) => s.focus)) !== a })
  await step('聚焦搜索打开软件', async () => { await page.keyboard.press('Control+Space'); await wait(300); await page.keyboard.type('日历'); await wait(300); await page.keyboard.press('Enter'); await win('calendar').waitFor({ timeout: 3000 }); return true })
  await step('聚焦搜索直接计算', async () => { await page.keyboard.press('Control+Space'); await wait(300); await page.keyboard.type('12*12'); await wait(300); const t = await page.locator('.os').first().innerText(); await page.keyboard.press('Escape'); return [t.includes('144'), t] })
  await step('启动台', async () => { await page.keyboard.press('Alt+KeyA'); await wait(500); const v = await os((s) => s.panel); await page.screenshot({ path: 'tests/shots/x_launchpad.jpg', type: 'jpeg', quality: 80 }); await page.keyboard.press('Escape'); await wait(400); return v === 'launchpad' && !(await os((s) => s.panel)) })
  await step('调度中心', async () => { await os((s) => s.set({ panel: 'mission' })); await wait(700); await page.screenshot({ path: 'tests/shots/x_mission.jpg', type: 'jpeg', quality: 80 }); await page.locator('.miss-hit').first().click(); await wait(500); return !(await os((s) => s.panel)) })
  await step('控制中心', async () => { await os((s) => s.set({ panel: 'control' })); await wait(400); await page.screenshot({ path: 'tests/shots/x_control.jpg', type: 'jpeg', quality: 80 }); await page.keyboard.press('Escape'); return true })
  await step('通知中心', async () => { await os((s) => { s.notify('notes', '测试', '内容'); s.set({ panel: 'notif' }) }); await wait(500); const v = await page.getByText('内容').first().isVisible(); await page.screenshot({ path: 'tests/shots/x_notif.jpg', type: 'jpeg', quality: 80 }); await page.keyboard.press('Escape'); return v })
  await step('苹果菜单 → 关于本机', async () => { await wait(300); await page.locator('.menubar button').first().click(); await wait(200); await page.getByText('关于本机').first().click(); await page.locator('.about').waitFor(); await wait(300); await page.screenshot({ path: 'tests/shots/x_about.jpg', type: 'jpeg', quality: 80 }); const t = await page.locator('.about').innerText(); await btn(page.locator('.about'), '关闭').click(); return t.includes('M4 Max') && t.includes('模拟') })
  await step('桌面右键菜单 → 新建文件夹', async () => { await os((s) => s.wins.forEach((w) => s.close(w.id))); await wait(400); await os((s) => s.set({ toasts: [] })); await wait(500); const n = await page.locator('.dicon').count(); await page.mouse.click(300, 400, { button: 'right' }); await wait(200); await page.getByText('新建文件夹', { exact: true }).last().click(); await wait(300); await page.keyboard.press('Enter'); await wait(200); return (await page.locator('.dicon').count()) === n + 1 })
  await step('拖动桌面图标改变布局', async () => { const i = page.locator('.dicon').first(), a = await i.boundingBox(); await drag(a.x + a.width / 2, a.y + 25, a.x - 400, a.y + 225, 15); await wait(300); const b = await page.locator('.dicon').first().boundingBox(); return [Object.keys(await os((s) => s.icons)).length > 0, [a, b]] })
  await step('锁屏再登录', async () => { await page.keyboard.press('Alt+KeyL'); await until(() => window.__macverse.layer(1).machine.getState().power === 'locked'); await wait(600); await page.keyboard.press('Enter'); await wait(300); if ((await mac()).power !== 'desktop') await page.locator('.os').first().getByRole('button', { name: /登录/ }).first().click(); await until(() => window.__macverse.layer(1).machine.getState().power === 'desktop', null, 3000); return true })
  await step('中英文界面切换', async () => { await os((s) => s.conf({ lang: 'en' })); await wait(300); const t = await page.locator('.menubar').innerText(); await os((s) => s.conf({ lang: 'zh' })); return [/File|Finder/.test(t), t] })
}

/* ================= 文件类软件 ================= */
S.files = async () => {
  await desktop()
  const node = (name) => os((s, _, a) => { const n = Object.values(s.nodes).find((x) => x.name === a); return n ? { ...n, dir: s.nodes[n.parent]?.name } : null }, name)
  await openApp('finder', { dir: 'documents' }); let f = win('finder')
  await step('访达：新建并命名文件夹', async () => { await btn(f, '新建文件夹').click(); await wait(250); await page.keyboard.press('Control+KeyA'); await page.keyboard.type('项目'); await page.keyboard.press('Enter'); await wait(200); return !!(await node('项目')) })
  await step('访达：导入真实文件', async () => { await pick(() => btn(f, '导入文件').click(), [{ name: '导入.txt', mimeType: 'text/plain', buffer: Buffer.from('你好') }]); await wait(300); return (await node('导入.txt'))?.content === '你好' })
  await step('访达：重新命名', async () => { await f.locator('[data-node="导入.txt"]').click(); await page.keyboard.press('F2'); await wait(200); await page.keyboard.press('Control+KeyA'); await page.keyboard.type('说明.txt'); await page.keyboard.press('Enter'); await wait(200); return !!(await node('说明.txt')) && !(await node('导入.txt')) })
  await step('访达：复制与粘贴', async () => { await f.locator('[data-node="说明.txt"]').click(); await page.keyboard.press('Control+KeyC'); await f.locator('[data-node="项目"]').dblclick(); await wait(250); await page.keyboard.press('Control+KeyV'); await wait(250); return [(await os((s) => Object.values(s.nodes).filter((n) => n.name === '说明.txt').length)) === 2] })
  await step('访达：拖放移动', async () => { await btn(f, '后退').click(); await wait(200); await f.locator('[data-node="说明.txt"]').dragTo(f.locator('[data-node="项目"]')); await wait(300); return await os((s) => { const d = Object.values(s.nodes).find((n) => n.name === '项目'); return Object.values(s.nodes).filter((n) => n.parent === d.id).length === 2 }) })
  await step('访达：搜索', async () => { await f.getByPlaceholder('搜索').fill('说明'); await wait(250); const n = await f.locator('[data-node]').count(); await f.getByPlaceholder('搜索').fill(''); return [n === 2, n] })
  await step('访达：列表视图', async () => { await f.locator('.seg button').nth(1).click(); await wait(200); const v = await f.locator('table.f-list').isVisible(); await f.locator('.seg button').first().click(); return v })
  await step('访达：删除到废纸篓', async () => { await f.locator('[data-node="项目"]').click(); await page.keyboard.press('Delete'); await wait(250); return (await node('项目')).parent === 'trash' })
  await os((s) => s.quit('finder')); await openApp('trash'); let t = win('trash')
  await step('废纸篓：恢复', async () => { await t.locator('[data-node="项目"]').click(); await btn(t, '放回原处').click(); await wait(200); return (await node('项目')).parent === 'documents' })
  await step('废纸篓：清空需要确认', async () => { await os((s) => { const n = Object.values(s.nodes).find((x) => x.name === '项目'); s.fsDo((m) => { }); void n }); await os((s, st) => { s.put('垃圾.txt', 'trash', { content: 'x' }) }); await wait(200); await btn(t, '清空').click(); await wait(300); const d = await os((s) => !!s.dialog); await page.keyboard.press('Enter'); await wait(300); if (await os((s) => !!s.dialog)) await page.locator('.dlg .btn.danger, .dlg .btn.pri').first().click(); await wait(300); return d && !(await node('垃圾.txt')) })
  await os((s) => s.quit('trash')); await openApp('terminal'); let tm = win('terminal')
  const run = async (c) => { await tm.locator('input').fill(c); await page.keyboard.press('Enter'); await wait(120); return tm.innerText() }
  await step('终端：help ls cd pwd mkdir touch cat echo date', async () => { await tm.click(); const h = await run('help'); await run('mkdir 工程 && cd 工程'); await run('echo 你好世界 > a.txt'); await run('touch b.txt'); const c = await run('cat a.txt'), l = await run('ls'), p = await run('pwd'), d = await run('date'); return [h.includes('mkdir') && c.includes('你好世界') && l.includes('b.txt') && p.includes('工程') && d.includes('2'), p.slice(-300)] })
  await step('终端：与访达共用文件', async () => (await node('a.txt'))?.content.trim() === '你好世界')
  await step('终端：clear 与错误命令', async () => { const e = await run('notacommand'); await run('clear'); const a = await tm.innerText(); return e.includes('notacommand') && !a.includes('notacommand') })
  await os((s) => s.quit('terminal')); await openApp('textedit'); let te = win('textedit')
  await step('文本编辑：中文输入与存储', async () => { await te.getByLabel('文稿内容').click(); await page.keyboard.insertText('第一行 中文'); await page.keyboard.press('Enter'); await page.keyboard.type('second'); await page.keyboard.press('Control+KeyS'); await wait(400); if (await te.locator('.sheet').count()) { await te.locator('.sheet input[type=text]').fill('文章.txt'); await te.locator('.sheet .btn.pri').click(); await wait(300) } const n = await node('文章.txt'); return [n?.content === '第一行 中文\nsecond', n] })
  await step('文本编辑：剪切与粘贴', async () => { const a = te.getByLabel('文稿内容'); await a.click(); await page.keyboard.press('Control+KeyA'); await page.keyboard.press('Control+KeyX'); const e = await a.inputValue(); await page.keyboard.press('Control+KeyV'); await page.keyboard.press('Control+KeyV'); return e === '' && (await a.inputValue()).split('第一行').length === 3 })
  await step('文本编辑：字号调整', async () => { await te.getByLabel('字号').fill('28'); await wait(150); return (await te.getByLabel('文稿内容').evaluate((e) => getComputedStyle(e).fontSize)) === '28px' })
  await step('文本编辑：导出', async () => { const [d] = await Promise.all([page.waitForEvent('download'), btn(te, '导出').click()]); return d.suggestedFilename().endsWith('.txt') })
  await os((s) => s.quit('textedit')); if (await os((s) => !!s.dialog)) await os((s) => s.dialog.resolve(true)); await openApp('notes'); let n = win('notes')
  await step('备忘录：新建、输入、自动保存', async () => { await btn(n, '新建备忘录').click(); await wait(200); await page.keyboard.type('Shopping'); await page.keyboard.press('Enter'); await page.keyboard.insertText('牛奶'); await wait(500); const l = await os((s) => s.data.notes.list); return [l.length === 2 && l.some((x) => x.text.includes('牛奶')), l] })
  await step('备忘录：粗体格式', async () => { await page.keyboard.press('Control+KeyA'); await page.keyboard.press('Control+KeyB'); await wait(300); return (await os((s) => s.data.notes.list.find((x) => x.text.includes('牛奶')).html)).match(/<b>|<strong>|bold/) !== null })
  await step('备忘录：搜索', async () => { await n.getByPlaceholder('搜索').fill('牛奶'); await wait(250); const c = await n.locator('.nt-i').count(); await n.getByPlaceholder('搜索').fill(''); return [c === 1, c] })
  await step('备忘录：删除', async () => { await btn(n, '删除').click(); await wait(250); return (await os((s) => s.data.notes.list.length)) === 1 })
  await os((s) => s.quit('notes')); await openApp('vscode'); let v = win('vscode')
  await step('VS Code：编辑后预览实时更新', async () => { await v.locator('.cm-content').click(); await page.keyboard.press('Control+KeyA'); await page.keyboard.insertText('<!doctype html><h1 id="k">预览成功</h1><script>console.log("日志"+(1+2))</script>'); await wait(1200); const fr = v.frameLocator('iframe'); return (await fr.locator('#k').innerText({ timeout: 4000 })) === '预览成功' && (await v.innerText()).includes('日志3') })
  await step('VS Code：语法高亮', async () => (await v.locator('.cm-content span[class]').count()) > 3)
  await step('VS Code：存储', async () => { await v.locator('.cm-content').click(); await page.keyboard.press('Control+KeyS'); await wait(300); return (await node('index.html')).content.includes('预览成功') })
  await step('VS Code：预览处于沙箱中', async () => { const s = await v.locator('iframe').getAttribute('sandbox'); return [!!s && !s.includes('allow-same-origin'), s] })
}

/* ================= 媒体与创作 ================= */
S.media = async () => {
  await desktop()
  await openApp('photos'); const p = win('photos')
  await step('照片：导入本地图片', async () => { const b = await png(64, 48); const a = await p.locator('.ph-t').count(); await pick(() => p.getByRole('button', { name: '导入' }).first().click(), [{ name: '红.png', mimeType: 'image/png', buffer: b }]); await wait(500); return (await p.locator('.ph-t').count()) === a + 1 })
  await step('照片：打开、放大、旋转', async () => { await p.locator('.ph-t').first().dblclick(); await p.locator('.ph-v img').waitFor(); const g = () => p.locator('.ph-v img').getAttribute('style'); const a = await g(); await btn(p, '放大').click(); await wait(100); const b = await g(); await btn(p, '旋转').click(); await wait(100); const c = await g(); return a !== b && b !== c && c.includes('90deg') })
  await step('照片：幻灯片', async () => { await btn(p, '返回').click(); await wait(200); await btn(p, '幻灯片').click(); await wait(600); const v = await p.locator('.ph-v.show').isVisible(); await page.screenshot({ path: 'tests/shots/x_slide.jpg', type: 'jpeg', quality: 75 }); await page.keyboard.press('Escape'); await wait(300); return v && (await mac()).mode === 'operate' })
  await step('照片：新建相簿', async () => { await p.getByText('新建相簿').click(); await wait(300); if (await os((s) => !!s.dialog)) { await page.keyboard.type('旅行'); await page.keyboard.press('Enter') } await wait(300); return (await os((s) => (s.data.albums ?? []).length)) === 1 })
  await os((s) => s.quit('photos')); await openApp('music'); const m = win('music')
  const au = () => page.evaluate(() => { const a = [...document.querySelectorAll('audio')].at(-1) ?? window.__audioEl; return a ? { t: a.currentTime, p: a.paused, v: a.volume, src: a.src } : null })
  const txt = () => m.locator('.mu-c').innerText()
  await step('音乐：播放并推进进度', async () => { await m.locator('.pp').click(); await until(() => /0:0[1-9]/.test(document.querySelector('.mu-c').innerText)); return true })
  await step('音乐：下一首与上一首', async () => { const a = await m.locator('tr.cur').getAttribute('data-node'); await btn(m, '下一首').click(); await wait(400); try { await until(() => /0:0[1-9]/.test(document.querySelector('.mu-c').innerText)) } catch { return [false, await page.evaluate(() => { const a = document.querySelector('audio'); return [a.src, a.paused, a.currentTime, a.readyState, a.error?.code, document.querySelector('.win[data-app=music]').innerText] })] } const b = await m.locator('tr.cur').getAttribute('data-node'); return [a !== b, [a, b]] })
  await step('音乐：暂停', async () => { await m.locator('.pp').click(); await wait(200); const a = await txt(); await wait(1300); const b = await txt(); return [a === b, [a, b]] })
  await step('音乐：拖动进度与音量', async () => { await m.getByLabel('播放进度').fill('10'); await wait(200); await m.getByLabel('音量').fill('0.3'); await wait(150); return [/0:10/.test(await txt()), await txt(), await au()] })
  await step('音乐：导入本地音频', async () => { const sr = 8000, n = sr, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 5) * 8000, 44 + i * 2); const c = await m.locator('tr[data-node]').count(); await pick(() => m.getByRole('button', { name: '导入' }).first().click(), [{ name: 'tone.wav', mimeType: 'audio/wav', buffer: b }]); await wait(500); return (await m.locator('tr[data-node]').count()) === c + 1 })
  await os((s) => s.quit('music')); await openApp('quicktime'); const q = win('quicktime')
  await step('QuickTime：生成并播放视频', async () => { await q.getByRole('button', { name: '生成示例影片' }).click(); await q.locator('video').waitFor({ timeout: 25000 }); await wait(1200); const v = await q.locator('video').evaluate((e) => [e.currentTime, e.videoWidth]); return [v[0] > 0.2 && v[1] > 0, v] })
  await step('QuickTime：倍速、进度、音量、暂停', async () => { await page.mouse.move(800, 450); await q.getByLabel('播放速度').selectOption({ index: 0 }); const r = await q.locator('video').evaluate((e) => e.playbackRate); await q.getByLabel('播放进度').fill('1'); await q.getByLabel('音量').fill('0.2'); await wait(150); const vo = await q.locator('video').evaluate((e) => e.volume); if (!(await q.locator('video').evaluate((e) => e.paused))) await q.getByRole('button', { name: '暂停' }).click(); await wait(100); const pz = await q.locator('video').evaluate((e) => e.paused); return [r !== 1 && vo < 0.5 && pz, [r, vo, pz]] })
  await os((s) => s.quit('quicktime')); await openApp('paint'); const c = win('paint')
  const px = (x, y) => c.locator('.pt-c canvas').first().evaluate((e, [x, y]) => [...e.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3).join(), [x, y])
  const at = async (x, y) => { const b = await c.locator('.pt-c canvas').first().boundingBox(); return [b.x + x / 1280 * b.width, b.y + y / 800 * b.height] }
  const D = async (a, b) => { const p1 = await at(...a), p2 = await at(...b); await drag(...p1, ...p2, 10) }
  await step('画板：笔刷', async () => { await c.locator('.pal button').nth(3).click(); await D([200, 200], [500, 200]); return [(await px(350, 200)) !== '255,255,255', await px(350, 200)] })
  await step('画板：撤销与重做', async () => { await btn(c, '撤销').click(); await wait(150); const a = await px(350, 200); await btn(c, '重做').click(); await wait(150); return a === '255,255,255' && (await px(350, 200)) !== a })
  await step('画板：矩形与橡皮', async () => { await c.getByRole('button', { name: /矩形/ }).click(); await D([600, 300], [900, 500]); const a = await px(600, 400); await c.getByRole('button', { name: /橡皮/ }).click(); await D([200, 200], [500, 200]); return [a !== '255,255,255' && (await px(350, 200)) === '255,255,255', a] })
  await step('画板：导出 PNG', async () => { const [d] = await Promise.all([page.waitForEvent('download'), btn(c, '导出 PNG').click()]); return d.suggestedFilename().endsWith('.png') })
  await step('画板：存储到虚拟磁盘', async () => { const a = await os((s) => Object.values(s.nodes).filter((n) => /png$/.test(n.name)).length); await btn(c, '存储').click(); await wait(400); if (await c.locator('.sheet').count()) { await c.locator('.sheet .btn.pri').click(); await osUntil("Object.values(s.nodes).some((n)=>/画作/.test(n.name))"); await wait(200) } const b = await os((s) => Object.values(s.nodes).filter((n) => /png$/.test(n.name)).length); return [b === a + 1, [a, b, await os((s) => Object.values(s.nodes).filter((n) => /png$/.test(n.name)).map((n) => n.name + ':' + n.parent))]] })
}

/* ================= 工具类软件 ================= */
S.tools = async () => {
  await desktop()
  await openApp('calculator'); const c = win('calculator')
  await step('计算器：鼠标 7×8−6', async () => { for (const k of ['7', '×', '8', '−', '6', '=']) await btn(c, k).click(); return [(await c.innerText()).includes('50'), await c.innerText()] })
  await step('计算器：键盘 1.5+2.25', async () => { await c.getByRole('button', { name: /^A?C$/ }).click(); await page.keyboard.type('1.5+2.25'); await page.keyboard.press('Enter'); await wait(150); return [(await c.innerText()).includes('3.75'), await c.innerText()] })
  await step('计算器：科学计算与历史', async () => { await btn(c, '科学计算').click(); await wait(300); const v = await c.getByRole('button', { name: 'sin' }).first().isVisible(); await btn(c, '历史记录').click(); await wait(200); return v && /3\.75/.test(await c.innerText()) })
  await os((s) => s.quit('calculator')); await openApp('calendar'); const k = win('calendar')
  await step('日历：今天的日期正确', async () => (await k.locator('.today i').innerText()) === String(new Date().getDate()))
  await step('日历：添加、修改、删除日程', async () => {
    await k.getByRole('button', { name: '添加日程' }).click(); await k.locator('.sheet input[type=text]').first().fill('评审会'); await page.keyboard.press('Enter'); await wait(200)
    const a = await os((s) => s.data.calendar.length); await k.locator('.cal-s > button').first().click(); await k.locator('.sheet input[type=text]').first().fill('评审会 2'); await page.keyboard.press('Enter'); await wait(200)
    const b = await os((s) => s.data.calendar[0].title); await k.locator('.cal-s > button').first().click(); await k.locator('.sheet').getByRole('button', { name: /删除/ }).click(); await wait(250); if (await os((s) => !!s.dialog)) await page.keyboard.press('Enter'); await wait(200)
    return [a === 1 && b === '评审会 2' && (await os((s) => s.data.calendar.length)) === 0, [a, b]]
  })
  await step('日历：切换月份', async () => { const a = await k.locator('.cal-t').innerText(); await btn(k, '下个月').click(); return (await k.locator('.cal-t').innerText()) !== a })
  await os((s) => s.quit('calendar')); await openApp('clock'); const t = win('clock')
  await step('时钟：默认曼谷时间', async () => { const x = await t.innerText(); const h = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }).format(new Date()); return [x.includes('曼谷') && x.includes(h), h] })
  await step('时钟：秒表', async () => { await btn(t, '秒表').click(); await btn(t, '启动').click(); await wait(600); await btn(t, '计次').click(); await btn(t, '停止').click(); const a = await t.innerText(); await wait(300); return a === await t.innerText() && /00:00\.[5-9]|0:00\.[5-9]|00:0[01]/.test(a) })
  await step('时钟：计时器到时通知', async () => { await btn(t, '计时器').click(); const i = t.locator('.hms input'); await i.nth(0).fill('0'); await i.nth(1).fill('0'); await i.nth(2).fill('2'); await btn(t, '启动').click(); await os((s) => s.quit('clock')); await osUntil("s.notices.some((n)=>n.title==='倒计时结束')", 6000); return true })
  await step('时钟：添加闹钟', async () => { await openApp('clock'); await btn(win('clock'), '闹钟').click(); await win('clock').getByRole('button', { name: '添加闹钟' }).click(); await wait(200); await win('clock').locator('.sheet .btn.pri').click(); await wait(200); return (await os((s) => s.data.alarms.length)) === 1 })
  await os((s) => s.quit('clock')); await openApp('settings'); const g = win('settings')
  await step('设置：深色与浅色', async () => { await g.getByText('外观', { exact: true }).first().click(); await wait(150); await g.getByRole('button', { name: '深色' }).click(); await wait(200); const a = await os((s) => s.settings.theme); await g.getByRole('button', { name: '浅色' }).click(); await wait(200); return a === 'dark' && (await os((s) => s.settings.theme)) === 'light' })
  await step('设置：更换墙纸', async () => { const a = await os((s) => s.settings.wallpaper); await g.getByText('墙纸', { exact: true }).first().click(); await wait(400); await page.screenshot({ path: 'tests/shots/x_walls.jpg', type: 'jpeg', quality: 78 }); await g.locator('.wt').nth(2).click(); await wait(300); return (await os((s) => s.settings.wallpaper)) !== a })
  await step('设置：逐页打开无错误', async () => { for (const i of await g.locator('aside button').all()) { await i.click(); await wait(90) } return !(await page.locator('.crash').count()) })
  await os((s) => s.quit('settings')); await openApp('appstore'); const a = win('appstore')
  await step('App Store：安装、打开、卸载', async () => {
    const r = a.locator('[data-app-row="mines"]').first(); await r.locator('.as-b').click(); await wait(250); const bar = await a.getByRole('progressbar').count(); await osUntil("s.installed.includes('mines')", 12000)
    await wait(250); await a.locator('[data-app-row="mines"]').first().locator('.as-b').click(); await win('mines').waitFor(); await os((s) => s.quit('mines')); await wait(300)
    await a.locator('[data-app-row="mines"]').first().click(); await wait(250); await btn(a, '卸载').click(); await wait(300); if (await os((s) => !!s.dialog)) await page.locator('.dlg .btn.danger, .dlg .btn.pri').first().click(); await wait(300); return [bar > 0 && !(await os((s) => s.installed.includes('mines'))), bar]
  })
  await step('App Store：搜索', async () => { await a.getByPlaceholder('搜索软件').fill('钢琴'); await wait(250); return (await a.locator('[data-app-row]').count()) === 1 })
  await os((s) => s.quit('appstore')); await openApp('notes'); await openApp('activity'); const x = win('activity')
  await step('活动监视器：实时 FPS 与模拟标注', async () => { const s = await x.innerText(); await btn(x, '实测数据').click(); await until(() => /[1-9]\d*\s*FPS/.test(document.querySelector('.win[data-app=activity]').innerText)); return [s.includes('模拟'), s] })
  await step('活动监视器：结束软件', async () => { await btn(x, '进程（模拟）').click(); await wait(200); await x.locator('[data-proc="notes"]').click(); await btn(x, '退出所选软件').click(); await wait(400); if (await os((s) => !!s.dialog)) await page.locator('.dlg .btn.danger, .dlg .btn.pri').first().click(); await wait(300); return !(await os((s) => s.wins.some((w) => w.app === 'notes'))) })
}

/* ================= 联网软件 ================= */
S.online = async () => {
  await desktop()
  await openApp('maps'); const mp = win('maps')
  await step('地图：默认曼谷并载入图块', async () => { await wait(1800); return (await mp.locator('img.leaflet-tile-loaded').count()) > 3 })
  await step('地图：缩放与拖动', async () => { const g = () => mp.locator('.leaflet-map-pane').getAttribute('style'); const z = await mp.locator('img.leaflet-tile').first().getAttribute('src'); await btn(mp, '放大').click(); await wait(700); const s = await g(); const b = await mp.boundingBox(); await drag(b.x + b.width * .6, b.y + b.height * .6, b.x + b.width * .6 - 120, b.y + b.height * .6 - 60); await wait(300); return (await g()) !== s && (await mp.locator('img.leaflet-tile').last().getAttribute('src')) !== z })
  await step('地图：搜索地点', async () => { await mp.getByLabel('搜索地点').fill('Chiang Mai'); await page.keyboard.press('Enter'); await until(() => /Chiang Mai|清迈|เชียงใหม่/.test(document.querySelector('.map-s')?.innerText ?? ''), null, 12000); return true })
  await os((s) => s.quit('maps')); await openApp('safari'); const sf = win('safari')
  const go = async (u) => { await sf.getByLabel('地址与搜索').click(); await wait(80); await sf.getByLabel('地址与搜索').fill(u); await page.keyboard.press('Enter'); await wait(500) }
  await step('Safari：打开允许嵌入的网站', async () => { await go('https://example.com'); await wait(1500); return (await sf.locator('iframe').first().getAttribute('src')).includes('example.com') })
  await step('Safari：不可嵌入的网站提供新标签页打开', async () => { await go('github.com'); return btn(sf, '在新标签页打开').isVisible() })
  await step('Safari：后退与前进', async () => { await sf.getByRole('button', { name: '后退' }).click(); await wait(300); const v = await sf.getByLabel('地址与搜索').inputValue(); await sf.getByRole('button', { name: '前进' }).click(); await wait(300); return [v.includes('example') && (await sf.getByLabel('地址与搜索').inputValue()).includes('github'), v] })
  await step('Safari：标签页', async () => { await sf.getByRole('button', { name: /新建标签页/ }).first().click(); await wait(250); return (await sf.locator('[role=tab]').count()) === 2 })
  await step('Safari：搜索网页', async () => { await go('曼谷 历史'); await wait(2500); return /维基百科结果/.test(await sf.innerText()) })
}

/* ================= 持久化与重置 ================= */
S.persist = async () => {
  await desktop()
  await os((s) => {
    s.put('保留.txt', 'documents', { content: '还在' }); s.conf({ wallpaper: 'ember', theme: 'dark', dockSize: 70 }); s.set({ installed: ['mines'], icons: { ...s.icons, test: { x: 11, y: 22 } } })
    s.setData('calendar', [{ id: 'e', title: '持久', date: '2026-12-25', time: '', note: '', color: '#f00' }])
  })
  await openApp('photos'); const b = await png(32, 32)
  await pick(() => win('photos').getByRole('button', { name: '导入' }).first().click(), [{ name: '持久.png', mimeType: 'image/png', buffer: b }]); await wait(300)
  await openApp('notes'); await btn(win('notes'), '新建备忘录').click(); await wait(150); await page.keyboard.type('persist me'); await wait(1500)
  await page.reload(); await ready(page); await wait(800)
  await step('刷新后文件仍在', () => os((s) => Object.values(s.nodes).some((n) => n.name === '保留.txt' && n.content === '还在')))
  await step('刷新后壁纸、主题、Dock 仍在', () => os((s) => s.settings.wallpaper === 'ember' && s.settings.theme === 'dark' && s.settings.dockSize === 70))
  await step('刷新后已安装软件仍在', () => os((s) => s.installed.includes('mines')))
  await step('刷新后日历与备忘录仍在', () => os((s) => s.data.calendar?.[0]?.title === '持久' && s.data.notes?.list.some((n) => n.text.includes('persist me'))))
  await step('刷新后桌面布局仍在', () => os((s) => s.icons.test?.x === 11))
  if ((await mac()).intro) { await btn(page, '跳过').click(); await wait(600) }
  await page.locator('.cta').click(); await until(() => window.__macverse.layer(1).machine.getState().flat); await wait(400)
  await step('刷新后导入的图片可以显示', async () => { await openApp('photos'); await win('photos').locator('[data-node="持久.png"] img').waitFor({ timeout: 5000 }); return true })
  await step('没有向外部发送数据的请求', async () => [posts.length === 0, posts])
  await step('重置虚拟系统：取消则不变', async () => { await openApp('settings', { tab: 'privacy' }); await win('settings').getByText('隐私与数据').first().click(); await wait(250); await win('settings').getByRole('button', { name: '重置…' }).first().click(); await wait(300); const d = await os((s) => !!s.dialog); await os((s) => s.dialog.resolve(null)); await wait(200); return d && await os((s) => s.settings.wallpaper === 'ember') })
  await step('重置虚拟系统：确认后恢复初始', async () => { await win('settings').getByRole('button', { name: '重置…' }).first().click(); await wait(300); await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.locator('.dlg .btn.danger, .dlg .btn.pri').last().click()]); await ready(page); await wait(700); return os((s) => s.settings.wallpaper === 'verse' && !Object.values(s.nodes).some((n) => n.name === '保留.txt')) })
}
const posts = []

/* ================= 运行 ================= */
const args = process.argv.slice(2)
if (args[0] === '--one') {
  const t0 = Date.now(), L = await launch({ w: 1600, h: 900 }); ({ page, ctx, errors } = L); page.setDefaultTimeout(7000)
  page.on('request', (r) => { if (r.method() !== 'GET' && !r.url().startsWith(new URL(URL_).origin) && !r.url().startsWith('blob:')) posts.push(r.method() + ' ' + r.url()) })
  await step(`【${args[1]}】启动`, async () => {})
  try { await S[args[1]]() } catch (e) { ok(`【${args[1]}】未中断`, false, e.message.split('\n').slice(0, 4).join(' | ')); await page.screenshot({ path: `tests/shots/fail-${args[1]}-abort.png` }).catch(() => {}) }
  const errs = [...new Set(errors)].filter((e) => !/THREE.Clock: This module|net::ERR|Failed to load resource|status of [45]\d\d/.test(e))
  ok(`【${args[1]}】控制台无错误`, !errs.length, errs.join(' || ').slice(0, 900))
  await L.browser.close()
  console.log(`@@${JSON.stringify({ suite: args[1], pass, fail, ms: Date.now() - t0 })}`)
  process.exit(fail ? 1 : 0)
} else {
  const names = args.length ? args : Object.keys(S), q = [...names], out = {}
  const worker = async () => { for (let n; (n = q.shift()); ) await new Promise((r) => { let b = ''; const p = spawn(process.execPath, ['tests/e2e.mjs', '--one', n], { stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', (d) => (b += d)); p.on('exit', () => { out[n] = b; r() }) }) }
  const t0 = Date.now(); await Promise.all(Array.from({ length: Math.min(+(process.env.JOBS || 4), names.length) }, worker))
  let P = 0, F = 0, md = ''
  for (const n of names) { const m = out[n].match(/@@(.*)/); const r = m ? JSON.parse(m[1]) : { pass: 0, fail: 1, ms: 0 }; P += r.pass; F += r.fail; const body = out[n].replace(/@@.*\n?/, ''); if (process.env.VERBOSE) console.log(body); else console.log(body.split('\n').filter((l) => /^FAIL/.test(l)).join('\n') || `${n}: 全部 ${r.pass} 项通过（${(r.ms / 1000).toFixed(0)}s）`); md += `\n## ${n}\n\n${body.trim()}\n` }
  mkdirSync('tests/shots', { recursive: true }); writeFileSync('tests/shots/e2e-result.md', md)
  console.log(`\n合计：通过 ${P}，失败 ${F}，用时 ${((Date.now() - t0) / 1000).toFixed(0)}s`); process.exit(F ? 1 : 0)
}
