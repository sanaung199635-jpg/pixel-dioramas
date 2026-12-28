// 汇总运行时依赖的许可证原文到 public/licenses/
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), nm = join(root, 'node_modules'), out = join(root, 'public/licenses')
mkdirSync(out, { recursive: true })
for (const [f, p] of Object.entries({ three: 'three', react: 'react', zustand: 'zustand', idb: 'idb', 'camera-controls': 'camera-controls', rapier: '@dimforge/rapier3d-compat', crashcat: 'crashcat' })) copyFileSync(join(nm, p, 'LICENSE'), join(out, f + '.txt'))
const cat = (list) => list.map((p) => `==== ${p} ====\n\n${readFileSync(join(nm, p, 'LICENSE'), 'utf8')}`).join('\n\n')
writeFileSync(join(out, 'three-bvh.txt'), cat(['three-mesh-bvh', 'three-bvh-csg']))
writeFileSync(join(out, 'fonts-ofl.txt'), cat(['@fontsource/barlow-condensed', '@fontsource/orbitron', '@fontsource/rajdhani', '@fontsource/bungee']))
writeFileSync(join(out, 'gsap.txt'), `GSAP ${JSON.parse(readFileSync(join(nm, 'gsap/package.json'), 'utf8')).version}\nCopyright 2008-2025, GreenSock. All rights reserved.\n${JSON.parse(readFileSync(join(nm, 'gsap/package.json'), 'utf8')).license}\n\nGSAP 以“标准免费许可”发布，可在网站、应用与游戏中免费使用；禁止用于与 Webflow 竞争的可视化动画构建工具。\n`)
if (!existsSync(join(out, 'r3f.txt'))) console.log('缺少 r3f.txt：@react-three/fiber 的 npm 包没有附带许可证文件，请从其仓库取得')
