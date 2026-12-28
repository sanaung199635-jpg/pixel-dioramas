// 检查每个软件在默认尺寸和最小尺寸下，工具栏控件是否超出窗口。
import { launch, URL_, M, O, ready } from './lib.mjs'
const { browser, page } = await launch()
await page.goto(URL_); await ready(page); await M(page, { introT: 43 }); await page.waitForTimeout(500)
await M(page, { intro: false, introPower: null, power: 'desktop', mode: 'operate' }); await O(page, (s) => s.set({ welcomed: true, installed: ['reminders', 'g2048', 'mines', 'pomodoro', 'weather', 'piano'] })); await page.waitForTimeout(2500)
const mins = {"finder": [620, 320], "safari": [560, 380], "notes": [800, 360], "calculator": [248, 380], "photos": [600, 380], "music": [640, 400], "calendar": [640, 460], "clock": [520, 420], "terminal": [380, 220], "settings": [640, 420], "appstore": [680, 420], "vscode": [640, 380], "paint": [620, 420], "quicktime": [460, 300], "textedit": [420, 280], "activity": [600, 400], "maps": [560, 380], "trash": [480, 300], "reminders": [420, 320], "pomodoro": [320, 400], "weather": [420, 420], "g2048": [380, 520], "mines": [380, 460], "piano": [560, 300]}
let bad = 0
for (const a of 'finder,safari,notes,calculator,photos,music,calendar,clock,terminal,settings,appstore,vscode,paint,quicktime,textedit,activity,maps,trash,reminders,pomodoro,weather,g2048,mines,piano'.split(',')) {
  await O(page, (s, _, a) => s.open(a), a); await page.waitForTimeout(550)
  for (const min of [false, true]) {
    if (min) { await O(page, (s, _, a) => { const w = s.wins.find((x) => x.app === a[0]); s.patch(w.id, { w: a[1][0], h: a[1][1] }) }, [a, mins[a]]) ; await page.waitForTimeout(350) }
    const r = await page.evaluate((a) => { const w = document.querySelector(`.win[data-app="${a}"]`), W = w.getBoundingClientRect(); return [...w.querySelectorAll('.bar *, .tbx *, .mu-c *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 4 && (b.right > W.right - 2 || b.left < W.left) && !e.closest('[hidden]') }).map((e) => (e.className?.baseVal ?? e.className ?? '') + '<' + e.tagName + '>+' + Math.round(e.getBoundingClientRect().right - W.right)).slice(0, 3) }, a)
    if (r.length) { bad++; console.log(a, min ? '最小' : '默认', r.join(' | ')) }
  }
  await O(page, (s, _, a) => s.quit(a), a)
}
console.log(bad ? `FAIL ${bad}` : 'PASS 无溢出'); await browser.close()
