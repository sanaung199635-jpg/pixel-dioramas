// 上游来源、固定的提交号与本项目所做的修改。许可证名单与 vendor 说明由此生成。
export const SOURCES = {
  racing: ['Starter-Kit-Racing', '40942fb', '圈速面板改为中文；上报每圈成绩；三维库本地编译'],
  'pixel-pitch': ['retro-football', '611689c', '移除配乐与音序器（tunes / sequencer）；接入双手柄'],
  'neon-rumble': ['neon-rumble', 'aae5d27', '移除配乐（audio-tracks）；L1 / R1 / R2 自动搓招'],
  'rusted-cannon': ['rusted-cannon', '42f12e0', '移除 3 首配乐；主角改名为 “Rook Kane”'],
  avalanche: ['avalanche-run-web', 'b7d85a6', '移除合成器配乐；增加特技事件'],
  minigolf: ['minigolf', '02221db', '只取引擎与九个球场，自写本地单机 / 双人界面；移除 Svelte、Firebase、统计、在线功能与主题曲'],
  'hop-twins': ['retro-platformer', '9835295', '接入手柄与关卡事件'],
  antigravity: ['antigravity-game', 'd01c31b', 'three.js 与字体本地化；移除自动生成的低音配乐；修复零时间步时飞船消失'],
  'pitch-duel': ['game-football-duel', '5e1044f', '移除 service worker 与外部字体；接入双手柄；修正窗口尺寸为零时画面停住'],
  2048: ['2048', '478b6ec', '界面文字改为中文；分数写入主机排行榜'],
  q1k3: ['q1k3', '8ee9348', '移除配乐（music.js）；右摇杆瞄准；增加击败与通关事件'],
  trex: ['t-rex-runner', '5455bfa', '去除外部字体与网页说明；由主机统一按比例放大'],
  tower: ['tower_game', 'c6fa84a', '移除背景音乐、第三方品牌图与来源不明字体'],
  'radius-raid': ['radius-raid-js13k', '361ab51', '右摇杆瞄准并自动开火；操作提示改为手柄说法'],
  astray: ['Astray', 'd3c4f61', '贴图路径本地化；提示文字改为中文'],
}
export const REJECTED = [['HexGL', '6addc95', '标称 MIT，但核心文件混有 CC BY-NC 授权，授权不明确，未打包（改选 Astray 等）']]
