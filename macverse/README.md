# MacVerse — 电脑中的电脑

一台可以拆开、可以开机、可以真正使用的 3D 电脑。它的浏览器里，还有另一台。

**在线打开：** https://sanaung199635-jpg.github.io/pixel-dioramas/macverse/play/

## 启动

**Windows：** 双击 `启动MacVerse.bat`。首次运行会自动安装依赖并构建，之后直接打开浏览器。
需要 [Node.js](https://nodejs.org) 20.19 或更新版本。关闭黑色窗口即可停止。

**命令行（Windows / macOS）：**

```
npm install
npm run dev        # 开发模式   http://localhost:5188
npm run build      # 生产构建，输出到 dist/
npm run preview    # 预览生产版本 http://localhost:5189
```

**部署：** 把 `dist/` 整个文件夹上传到任意静态网站服务即可，支持子路径。必须通过 http(s) 访问，直接双击 `index.html` 打不开。

建议使用最新版 Chrome 或 Edge，并开启硬件加速。

## 三种模式

| 模式 | 操作 |
| --- | --- |
| 产品展示 | 左键拖动旋转，滚轮缩放，右键平移，双击空白处复位；点击键帽输入文字；拖动“开合”滑杆转动屏幕 |
| 内部拆解 | 自动分解；滑杆控制 0–100%；点击零件看介绍；“单独查看并旋转”后可向任意方向拖动 360°，双击回正，自动环绕按钮可让它持续转动 |
| 电脑操作 | 点击屏幕，镜头推进到全屏；按 ESC 返回 3D，窗口和文件都保留 |

右上角依次是：自动环绕、自由摄像机（WASD 移动，Q/E 升降）、视角、高清截图、画质、重播开场、隐藏界面。

开场动画：空格暂停或继续，ESC 跳过，也可以拖动进度条。

## 系统快捷键

| 按键 | 功能 | 按键 | 功能 |
| --- | --- | --- | --- |
| Ctrl/⌘ 空格 | 聚焦搜索 | Alt ` | 切换软件 |
| Ctrl/⌘ ↑ | 调度中心 | Alt A | 启动台 |
| Alt W | 关闭窗口 | Alt M | 最小化 |
| Alt Q | 退出软件 | Alt N | 新建窗口 |
| Alt Enter | 全屏 | Alt L | 锁屏 |
| Ctrl/⌘ Alt ← → ↑ | 左右分屏、填满 | Ctrl/⌘ , | 系统设置 |

把窗口拖到屏幕边缘或四角也能分屏。把指针停在绿色按钮上可以选择布局。

## 电脑里的电脑

打开 Safari，点击 MacVerse 横幅或输入 `macverse.local`。里面是另一台完整的电脑，有自己的开场动画、文件、壁纸和窗口。
最多嵌套 4 层。点击“返回上一层”回到外层，内层状态会保留。

## 彩蛋

- 长按 3D 电源键：关机界面
- 合上屏幕：睡眠；打开：恢复
- 敲真实键盘时，3D 键帽会同步下沉
- 3 种机身颜色，4 种场景

## 数据与隐私

- 所有数据保存在当前浏览器的 IndexedDB 里，没有服务器，不收集信息。
- 只有你主动选择导入的文件才会进入虚拟磁盘，也不会上传。
- 清除浏览器数据会一并清除虚拟电脑的内容。
- 重置：系统设置 → 隐私与数据 → 重置（会先要求确认）。
- 需要联网的功能：Safari、地图、天气。它们只发送你输入的网址、搜索词或查看的位置。

## 目录

```
src/three/     3D 模型、材质、场景、开场动画、渲染管线（电脑本体全部由代码生成）
src/assets/    场景用的扫描材质、内置壁纸与专辑封面
src/machine/   电脑外壳：电源、模式切换、3D 界面
src/os/        系统：窗口、桌面、程序坞、菜单栏、虚拟文件系统
src/apps/      18 款软件 + 6 款扩展
src/core/      存储、声音、画质、工具
tests/         单元测试与浏览器测试
tools/         壁纸与封面的生成脚本
```

## 测试

```
npm test             # 单元测试
npm run test:e2e     # 浏览器测试，需先启动 dev 或 preview，并已安装 Chrome
```

其他检查（同样需要先启动）：`node tests/deep.mjs` 递归全流程、`nest.mjs` 四层嵌套、`leak.mjs` 内存、`overflow.mjs` 布局、`perf.mjs` 帧率、`startup.mjs` 启动耗时、`tour.mjs` 逐屏截图（检查外观用）。

测试生产版本时，先设置环境变量 `MACVERSE_URL=http://localhost:5189/`。结果与已知限制见 [测试报告.md](测试报告.md)。

## 素材与许可

- 电脑模型、图标、壁纸、专辑封面、音乐都由本项目的代码生成。改了 `tools/wallshaders.ts` 后，启动开发服务器并运行 `node tools/bake-walls.mjs` 重新输出图片。
- 书桌与夜景里的胡桃木、亚麻、发财树、花盆纹理来自 [Poly Haven](https://polyhaven.com)（black_walnut_veneer_02、rough_linen、pachira_aquatica_01、ceramic_vase_01），皮革、灰泥、水泥来自 [ambientCG](https://ambientcg.com)（Leather026、Plaster001、Concrete034），均为 CC0 1.0，已压缩和裁剪。
- 界面字体为 Inter（SIL OFL 1.1）；中文使用系统自带字体，优先苹方和思源黑体，没有时用微软雅黑。

---

个人学习作品，与 Apple Inc. 无关。Apple、Mac、macOS 等是 Apple Inc. 的商标；VS Code、Safari、QuickTime 等名称归各自所有者。公开发布前请自行评估商标使用。
