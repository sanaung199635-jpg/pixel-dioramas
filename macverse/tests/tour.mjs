// 审美走查：一次浏览器把主要画面都拍下来。node tests/tour.mjs <输出前缀> [组,组] [软件,软件]
import { launch, URL_, M, O, ready } from './lib.mjs'
const [pre = 't', groups = 'intro,three,tear,os,apps', only = ''] = process.argv.slice(2), G = groups.split(',')
const { browser, page, errors } = await launch({ w: 1920, h: 1080 })
const shot = (n) => page.screenshot({ path: `tests/shots/${pre}_${n}.jpg`, type: 'jpeg', quality: 90 }), wait = (n) => page.waitForTimeout(n)
await page.goto(URL_); await ready(page); await wait(1500)
if (G.includes('intro')) for (const t of [1.5, 6, 12, 18, 25, 30, 36, 41]) { await M(page, { introT: t, introPlaying: false }); await wait(700); await shot('i' + String(t).replace('.', '_')) }
await M(page, { introT: 43, introPlaying: true }); await wait(1800)
if (G.includes('three')) {
  await shot('3a_black'); for (const [n, p] of Object.entries({ white: { env: 'white', color: 'silver' }, desk: { env: 'desk', color: 'black' }, night: { env: 'night', color: 'midnight' } })) { await M(page, p); await wait(1500); await shot('3b_' + n) }
  await M(page, { env: 'black', color: 'black' }); await wait(800)
}
if (G.includes('tear')) { await M(page, { mode: 'teardown' }); await wait(3500); await shot('4a_tear'); await M(page, { selected: 'soc', isolated: 'soc' }); await wait(1800); await shot('4b_soc'); await M(page, { selected: null, isolated: null, mode: 'showcase' }); await wait(2500) }
if (G.includes('os') || G.includes('apps')) {
  await M(page, { intro: false, introPower: null, power: 'login', mode: 'operate' }); await wait(2200); await shot('5a_login')
  await M(page, { power: 'desktop' }); await O(page, (s) => s.set({ welcomed: true })); await wait(1500); await shot('5b_desktop')
}
if (G.includes('os')) {
  await O(page, (s) => { s.open('finder'); s.open('notes'); s.open('safari') }); await wait(1200); await shot('5c_windows')
  for (const p of ['control', 'notif', 'spotlight', 'launchpad']) { await O(page, (s, _, p) => s.set({ panel: p }), p); await wait(900); await shot('5d_' + p); await O(page, (s) => s.set({ panel: null })); await wait(300) }
  await O(page, (s) => { for (const a of ['finder', 'notes', 'safari']) s.quit(a) }); await wait(400)
}
if (G.includes('apps')) for (const a of (only || 'finder,safari,notes,calculator,photos,music,calendar,clock,terminal,settings,appstore,vscode,paint,quicktime,textedit,activity,maps').split(',')) { await O(page, (s, _, a) => s.open(a), a); await wait(/maps|vscode|weather/.test(a) ? 1800 : 550); await page.locator(`.win[data-app="${a}"]`).screenshot({ path: `tests/shots/${pre}_6_${a}.jpg`, type: 'jpeg', quality: 90 }).catch(() => console.log('no window', a)); await O(page, (s, _, a) => s.quit(a), a); await wait(150) }
const e = errors.filter((x) => !/THREE.Clock/.test(x)); if (e.length) console.log(e.join('\n').slice(0, 800)); await browser.close()
