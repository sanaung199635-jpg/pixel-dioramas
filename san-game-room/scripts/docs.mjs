// 生成《许可证与作者名单.md》与 vendor/README.md（数据来自游戏库配置、致谢列表与 sources.mjs）
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GAMES } from '../src/games/catalog.ts'
import { LIBS } from '../src/system/credits.ts'
import { REJECTED, SOURCES } from './games/sources.mjs'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lic = (id) => readFileSync(join(root, 'public/games', id, 'LICENSE'), 'utf8').split('\n').find((l) => /copyright|unlicense|public domain/i.test(l))?.trim() ?? ''
const row = (g) => `| ${g.zh}（${g.en}） | ${g.author} | ${g.license} | [${g.repo.split('/').slice(-2).join('/')}](${g.repo}) @ \`${SOURCES[g.id][1]}\` | ${SOURCES[g.id][2]} | [LICENSE](public/games/${g.id}/LICENSE) |`
const head = '| 游戏 | 作者 | 许可证 | 来源与提交 | 本项目所做的修改 | 原文 |\n| --- | --- | --- | --- | --- | --- |\n'
for (const g of GAMES) if (!SOURCES[g.id]) throw new Error('缺少来源信息：' + g.id)
writeFileSync(join(root, '许可证与作者名单.md'), `# 许可证与作者名单

SAN GAME ROOM 是个人学习作品，与索尼互动娱乐无关，也未获其授权或认可。PlayStation、PS5、DualSense 是索尼互动娱乐的商标，本项目只用这些名称说明外形参考与手柄兼容性。主机、手柄、电视模型、系统界面、图标与游戏封面均为原创绘制，不含官方素材、固件或音效。

所有游戏都保留了原始 LICENSE 文件与作者署名；所有配乐文件和自动生成音乐的模块都已移除，只保留随游戏授权的短音效。

## 指定与备用游戏

${head}${GAMES.filter((g) => !g.picked).map(row).join('\n')}

## 自选的热门开源小游戏

${head}${GAMES.filter((g) => g.picked).map(row).join('\n')}

各 LICENSE 中的版权行：

${GAMES.map((g) => `- ${g.zh}：${lic(g.id) || '见原文'}`).join('\n')}

## 未采用

${REJECTED.map(([n, c, w]) => `- ${n}（\`${c}\`）：${w}`).join('\n')}

## 程序库、字体与音效

| 名称 | 作者 | 许可证 | 原文 |
| --- | --- | --- | --- |
${LIBS.map((l) => `| ${l.name} | ${l.by} | ${l.license} | ${l.file ? `[查看](public/${l.file})` : '—'} |`).join('\n')}
`)
writeFileSync(join(root, 'vendor/README.md'), `# 上游源码

这里只存放需要编译的四款游戏的源码（已按许可证保留 LICENSE）；其余游戏直接以静态文件形式位于 \`public/games/\`。

| 目录 | 上游 | 提交 | 修改 |
| --- | --- | --- | --- |
${Object.entries(SOURCES).filter(([id]) => existsSync(join(root, 'vendor', id))).map(([id, [n, c, w]]) => `| ${id} | ${n} | \`${c}\` | ${w} |`).join('\n')}

重新生成 \`public/games/\`：把上游仓库克隆到同一个目录并切换到上表提交，运行 \`node scripts/games/import.mjs <该目录>\` 导入，再运行 \`node scripts/games/build.mjs\` 编译上面四款。日常使用不需要这一步，成品已经在仓库里。
`)
console.log('已生成《许可证与作者名单.md》与 vendor/README.md')
