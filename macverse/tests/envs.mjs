import { launch, URL_, M, ready } from './lib.mjs'
const { browser, page, errors } = await launch()
await page.goto(URL_); await ready(page)
await M(page, { introT: 43 }); await page.waitForTimeout(2500)
for (const [n,p] of Object.entries({black:{env:'black'},white:{env:'white',color:'black'},desk:{env:'desk',color:'silver'},night:{env:'night',color:'midnight'}})) { await M(page,p); await page.waitForTimeout(1300); await page.screenshot({path:`tests/shots/e_${n}.jpg`,type:'jpeg',quality:85}) }
await M(page,{env:'black',color:'black',mode:'teardown'}); await page.waitForTimeout(4200); await page.screenshot({path:'tests/shots/e_tear.jpg',type:'jpeg',quality:85})
await M(page,{selected:'fanL',isolated:'fanL'}); await page.waitForTimeout(2500); await page.screenshot({path:'tests/shots/e_iso.jpg',type:'jpeg',quality:85})
console.log(errors.filter(e=>!/Clock/.test(e)).slice(0,5).join('\n')||'clean', await page.evaluate(()=>1))
await browser.close()
