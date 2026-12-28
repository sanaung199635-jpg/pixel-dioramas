import { launch, URL_, M, O, ready } from './lib.mjs'
const { browser, page, errors } = await launch({ w: 1440, h: 900, scheme: process.argv[2] || 'light' })
await page.goto(URL_); await ready(page)
await M(page, { introT: 43 }); await page.waitForTimeout(600)
await M(page, { intro: false, introPower: null, power: 'desktop', mode: 'operate' })
await page.waitForFunction(() => window.__macverse.layer(1).machine.getState().flat, null, { timeout: 15000 })
await O(page, (s) => s.set({ welcomed: true, installed: ['reminders','pomodoro','weather','g2048','mines','piano'] }))
await page.waitForTimeout(2600)
await page.screenshot({ path: 'tests/shots/a_desktop.jpg', type: 'jpeg', quality: 80 })
const list = (process.argv[3] || 'finder,safari,notes,calculator,photos,music,calendar,clock,terminal,settings,appstore,vscode,paint,quicktime,textedit,activity,maps,trash,reminders,pomodoro,weather,g2048,mines,piano').split(',')
for (const a of list) {
  const n = errors.length
  await O(page, (s, os, a) => { s.wins.forEach((w) => s.close(w.id)); s.open(a) }, a)
  await page.waitForTimeout(/maps|weather|vscode|photos/.test(a) ? 2600 : 1100)
  const el = page.locator('.win').last()
  await el.screenshot({ path: `tests/shots/a_${a}.jpg`, type: 'jpeg', quality: 85 }).catch((e) => console.log(a, 'shot failed', e.message.slice(0, 200)))
  if (errors.length > n) console.log(a, errors.slice(n).join('\n').slice(0, 700))
}
console.log('errors total', errors.filter((e) => !/Clock/.test(e)).length)
await browser.close()
