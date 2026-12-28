// 由 tests/results/*.json 生成 docs/测试报告.md。报告里的每个数字都来自结果文件，不手写。
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GAMES } from '../src/games/catalog.ts'
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dir = join(root, 'tests/results')
const J = (f) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : null), files = readdirSync(dir)
const sh = (c) => { try { return execSync(c, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch (e) { return (e.stdout ?? '').toString().trim() } }
const uf = join(os.tmpdir(), `sgr-unit-${process.pid}.json`); sh(`npx vitest run --reporter=json --outputFile="${uf}"`)
const u = (() => { try { return JSON.parse(readFileSync(uf, 'utf8')) } catch { return null } finally { rmSync(uf, { force: true }) } })()
const tsc = (() => { try { execSync('npx tsc --noEmit', { cwd: root, stdio: 'pipe' }); return '通过，无错误' } catch { return '有错误' } })()
const rooms = ['intro', 'views', 'disc', 'pad', 'fpv', 'gamepad', 'duo', 'power', 'look', 'teardown', 'profile'].map((k) => [k, J(`room-${k}.json`)])
const ZH = { intro: '开场动画', views: '四种视角与状态保持', disc: '实体光盘流程', pad: '3D 手柄与键盘', fpv: '第一人称显示与双手', gamepad: '手柄识别与映射（模拟数据）', duo: '本地双人', power: '电源与输入源', look: '房间、时间、配色、尺寸、画质', teardown: '拆解主机、手柄、电视', profile: '成就、截图、存档、备份' }
const games = GAMES.map((g) => [g, J(`game-${g.id}.json`)]), all = [...rooms.map((x) => x[1]), ...games.map((x) => x[1])]
const dates = all.filter(Boolean).map((x) => x.at).sort(), T = (s) => new Date(s).toLocaleString('zh-CN', { timeZone: 'Asia/Bangkok', hour12: false })
const mark = (b) => (b === undefined ? '未测' : b ? '✓' : '✗')
const ex = [...(J('extra-input.json')?.out ?? []), ...(J('extra-look.json')?.out ?? [])]
const ev = files.filter((f) => f.startsWith('events-')).flatMap((f) => J(f)), name = (id) => GAMES.find((g) => g.id === id)?.zh ?? id
const perf = ['1080', '4k'].map((k) => J(`perf-${k}.json`)).filter(Boolean), sw = J('perf-switch.json')
const roomOk = rooms.reduce((a, [, r]) => [a[0] + (r?.checks.filter((c) => c.ok).length ?? 0), a[1] + (r?.checks.length ?? 0)], [0, 0]), gOk = games.filter(([, r]) => r?.ok).length
const fails = [...rooms.flatMap(([k, r]) => (r ? r.checks.filter((c) => !c.ok).map((c) => `${ZH[k]}：${c.name}`) : [`${ZH[k]}：没有结果`])), ...games.filter(([, r]) => !r?.ok).map(([g, r]) => `${g.zh}：${r ? r.err ?? '有检查未通过' : '没有结果'}`), ...ex.filter((x) => !x.ok).map((x) => x.n)]
const det = (d) => (d === undefined || d === '' ? '' : `（${typeof d === 'object' ? JSON.stringify(d) : d}）`)
writeFileSync(join(root, 'docs/测试报告.md'), `# 测试报告

由 \`scripts/report.mjs\` 根据 \`tests/results/\` 中的实际结果生成。测试时间：${T(dates[0])} 至 ${T(dates.at(-1))}（曼谷时间），对象为生产构建 \`dist/\`。

## 结论

- 15 款游戏逐款启动、操作、暂停、恢复、重新开始、退出：**${gOk} / ${games.length} 款通过**
- 整机流程：**${roomOk[0]} / ${roomOk[1]} 项通过**
- 补充核对：${ex.filter((x) => x.ok).length} / ${ex.length} 项通过
- 单元测试：${u ? `${u.numPassedTests} / ${u.numTotalTests} 通过` : '未取得结果'}；类型检查：${tsc}
${fails.length ? '\n未通过：\n\n' + fails.map((f) => '- ' + f).join('\n') : ''}

## 没有验证的部分

- **实体手柄测试尚未验证。** 测试时没有连接真实手柄。识别、映射、死区、断开提示和双人分配只用模拟的 Gamepad 数据测试过；DualSense、DualShock 4、Xbox、Elite 的真机按键顺序、触摸板和振动都需要实际连接后确认。
- 没有把每款游戏打到通关。测试进入了实际游玩并确认操作有效，但后期关卡、结局画面和需要长时间游玩的成就没有逐一触发。
- 声音只检查了音频是否运行、音量与暂停是否生效，没有人工试听。
- 只在一台电脑的 Chrome 上测试过，没有测试 Edge、Firefox、Safari 和其他显卡。
- 截图由脚本拍摄并抽查，画面观感请以实际体验为准。

## 环境

| 项目 | 值 |
| --- | --- |
| 系统 | ${os.version()} ${os.release()} |
| 处理器 | ${os.cpus()[0].model.trim()} |
| 显卡 | ${perf[0]?.显卡与测试前占用.split(',')[0] ?? '—'} |
| 浏览器 | 系统 Chrome，无头模式，ANGLE D3D11 |
| Node.js | ${process.versions.node} |

## 逐款游戏

| 游戏 | 启动 | 实际游玩 | 操作有效 | 暂停冻结 | 恢复 | 重新开始 | 退出 | 计时 | 无外部请求 | 无报错 | 帧率 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${games.map(([g, r]) => { const c = r?.c ?? {}; return `| ${g.zh} | ${[c.启动, c.进入实际游玩, c.操作后画面变化, c.暂停冻结, c.恢复继续, c.重新开始, c.退出并返回主页, c.计时与次数, c.无外部请求, c.无脚本错误].map(mark).join(' | ')} | ${r?.fps ?? '—'} |` }).join('\n')}

“操作有效”指按键前后的画面有明显变化，“暂停冻结”指游戏内时钟停止且画面不变。帧率在电视全屏时测得，测试环境的刷新上限约 160；显示 60 的几款本身固定为 60 帧。

## 真实事件与成就

用键盘真实操作，直到游戏自己上报事件：

| 游戏 | 上报的事件 | 写入的最高分 |
| --- | --- | --- |
${ev.map((e) => `| ${name(e.id)} | ${e.events.length ? e.events.map((x) => '`' + x + '`').join('、') : '限时内没有触发'} | ${e.best ?? '—'} |`).join('\n')}

其余成就只核对过触发条件与代码中的上报点一致，没有实际打出来。

## 性能

测试页在沙发视角边渲染房间边运行《玩具赛车场》。${perf.map((p) => `${p.rows[0].分辨率} 测试开始前，其他程序已占用显卡 ${p.显卡与测试前占用.split(',')[1].trim()}`).join('；')}。占用越高，下面的数值越偏低。

| 分辨率 | 档位 | 帧率 | 95% 的帧快于 | 最慢一帧 |
| --- | --- | --- | --- | --- |
${perf.flatMap((p) => p.rows).map((r) => `| ${r.分辨率} | ${{ low: '标准', medium: '高画质', high: '超高画质', cinema: '摄影级' }[r.档位] ?? r.档位}${r.调整后 ? `（自动调到 ${r.调整后.倍率} 倍）` : ''} | ${r.沙发视角.fps} | ${r.沙发视角.p95} ms | ${r.沙发视角.max} ms |`).join('\n')}

${sw ? `切换时的最长停顿：\n\n| 操作 | 毫秒 |\n| --- | --- |\n${sw.rows.filter((r) => r.操作).map((r) => `| \`${r.操作.replace('__sgr.', '')}\` | ${r.最长停顿ms} |`).join('\n')}\n\n${(() => { const m = sw.rows.find((r) => r.一轮后); return m ? `四个房间反复切换 8 次后，显存中的几何体 ${m.一轮后.几何体} → ${m.再切8次后.几何体}，贴图 ${m.一轮后.贴图} → ${m.再切8次后.贴图}。` : '' })()}` : ''}

## 整机流程明细

${rooms.map(([k, r]) => `### ${ZH[k]}\n\n${r ? r.checks.map((c) => `- ${mark(c.ok)} ${c.name}${det(c.detail)}`).join('\n') : '没有结果'}`).join('\n\n')}

### 补充核对

${ex.map((x) => `- ${mark(x.ok)} ${x.n}${det(x.x)}`).join('\n')}

## 重新运行

\`npm run build\` 之后执行 \`npm run test:e2e\`，截图在 \`tests/shots/\`。
`)
console.log(`已生成 docs/测试报告.md：游戏 ${gOk}/${games.length}，整机 ${roomOk[0]}/${roomOk[1]}，未通过 ${fails.length}`)
