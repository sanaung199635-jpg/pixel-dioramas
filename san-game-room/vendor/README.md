# 上游源码

这里只存放需要编译的四款游戏的源码（已按许可证保留 LICENSE）；其余游戏直接以静态文件形式位于 `public/games/`。

| 目录 | 上游 | 提交 | 修改 |
| --- | --- | --- | --- |
| racing | Starter-Kit-Racing | `40942fb` | 圈速面板改为中文；上报每圈成绩；三维库本地编译 |
| pixel-pitch | retro-football | `611689c` | 移除配乐与音序器（tunes / sequencer）；接入双手柄 |
| avalanche | avalanche-run-web | `b7d85a6` | 移除合成器配乐；增加特技事件 |
| minigolf | minigolf | `02221db` | 只取引擎与九个球场，自写本地单机 / 双人界面；移除 Svelte、Firebase、统计、在线功能与主题曲 |

重新生成 `public/games/`：把上游仓库克隆到同一个目录并切换到上表提交，运行 `node scripts/games/import.mjs <该目录>` 导入，再运行 `node scripts/games/build.mjs` 编译上面四款。日常使用不需要这一步，成品已经在仓库里。
