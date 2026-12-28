// 游戏库配置：新增游戏只需在 public/games/<id>/ 放好游戏与 adapter.js，再在这里加一条。
export interface GameDef {
  id: string; zh: string; en: string; genre: string; players: string; max: 1 | 2
  /** 单人/双人启动按钮文字 */
  tagline: string; desc: string; controls: [string, string][]
  author: string; license: string; repo: string; year: string
  color: string; accent: string
  /** 排行榜：分数名称、排序、格式 */
  score: { name: string; lower?: boolean; unit?: string }
  picked?: boolean; mouse?: string
}
const R = 'https://github.com/'
export const GAMES: GameDef[] = [
  {
    id: 'racing', zh: '玩具赛车场', en: 'Starter Kit Racing', genre: '竞速', players: '1 人', max: 1, tagline: '油门到底，漂出最快圈',
    desc: '在低多边形的玩具赛道上驾驶小卡车冲刺。物理驱动的漂移手感、轮胎烟雾与路面胎痕，跑完一整圈即可刷新个人最快圈速。',
    controls: [['左摇杆 / 方向键', '转向'], ['R2 / ✕', '油门（R2 为线性）'], ['L2 / □', '刹车、倒车']],
    author: 'Kenney、mrdoob', license: 'MIT', repo: R + 'mrdoob/Starter-Kit-Racing', year: '2026', color: '#1b6b52', accent: '#ffd23f', score: { name: '最快圈速', lower: true, unit: '秒' },
  },
  {
    id: 'pixel-pitch', zh: '像素球场', en: 'Pixel Pitch', genre: '足球', players: '1–2 人', max: 2, tagline: '俯视视角的复古足球大战',
    desc: '致敬九十年代俯视足球：11 人制、越位之外的完整规则、点球与红黄牌，还有会吐槽的解说员。可单人对电脑，也可两只手柄同屏对战或合作。',
    controls: [['左摇杆', '移动'], ['✕', '传球 / 抢断'], ['□', '射门（按住蓄力）'], ['○', '高球'], ['△', '直塞'], ['R2', '冲刺'], ['Options', '暂停菜单']],
    author: 'Pixel Pitch contributors', license: 'MIT', repo: R + 'zsombornagy/retro-football', year: '2026', color: '#1d5a2a', accent: '#ffe14d', score: { name: '单场进球' },
  },
  {
    id: 'neon-rumble', zh: '霓虹格斗', en: 'Neon Rumble', genre: '格斗', players: '1–2 人', max: 2, tagline: '霓虹都市里的两回合定胜负',
    desc: '纯 Canvas 绘制的 2D 格斗：轻重攻击、跳跃压制、防御、投技与拆投、波动升龙和双搓超必杀。四名斗士、四个舞台，本地双人一触即发。',
    controls: [['左摇杆 / 方向键', '移动、跳跃、下蹲'], ['□ / △', '轻拳 / 重拳'], ['✕', '踢'], ['○', '远程攻击'], ['L1', '波动（自动搓招）'], ['R1', '升龙（自动搓招）'], ['R2', '超必杀'], ['L2', '投技 / 拆投']],
    author: 'koma', license: 'MIT', repo: R + 'hao035414-cmyk/neon-rumble', year: '2026', color: '#2a0f45', accent: '#ff4fa3', score: { name: '胜场' },
  },
  {
    id: 'rusted-cannon', zh: '锈蚀加农', en: 'Rusted Cannon', genre: '动作射击', players: '1 人', max: 1, tagline: '三场任务，三台战争机器',
    desc: '像素风横版射击战役：突破燃烧的城市、丛林河道与钢铁蜂巢，营救战俘、驾驶机甲，最后与巨型首领正面对决。',
    controls: [['左摇杆 / 方向键', '移动、瞄准'], ['□ / R2', '射击'], ['✕', '跳跃'], ['○ / R1', '手雷'], ['Options', '暂停']],
    author: 'Cyril Dieumegard', license: 'MIT', repo: R + 'CyrilDieumegard/rusted-cannon', year: '2026', color: '#5a2a16', accent: '#ff9a3c', score: { name: '最高分' },
  },
  {
    id: 'avalanche', zh: '雪崩狂奔', en: 'Avalanche Run', genre: '滑雪', players: '1 人', max: 1, tagline: '身后，是整座山的雪',
    desc: '沿着无尽雪坡一路向下，躲开树木与岩石，借助跳台旋转、抓板打出连击。雪崩永远在身后，慢一步就会被吞没。',
    controls: [['左摇杆', '转向（空中旋转）'], ['✕', '跳跃'], ['下 / R2', '俯冲；空中为抓板'], ['上 / L2', '刹车'], ['Options', '暂停']],
    author: 'Chris Gallagher', license: 'MIT', repo: R + 'git-cgallagher/avalanche-run-web', year: '2026', color: '#2d6f9e', accent: '#ff5a3c', score: { name: '最高分' },
  },
  {
    id: 'minigolf', zh: '嘉年华迷你高尔夫', en: 'Mini Golf Mania', genre: '运动', players: '1–2 人', max: 2, tagline: '九个洞，穿过整座游乐园',
    desc: '真实物理驱动的 3D 迷你高尔夫：坡道、弯墙、加速带、旋转风车与跳跃圈。单人挑战标准杆，双人轮流比拼总成绩。球场与进度全部保存在本机。',
    controls: [['左摇杆', '瞄准方向（L1 微调）'], ['按住 ✕ / R2', '蓄力，松开击球'], ['○', '取消蓄力'], ['右摇杆', '旋转镜头'], ['△', '俯瞰球道'], ['方向键上 / 下', '镜头远近']],
    author: 'Luiz Vicente', license: 'MIT', repo: R + 'LCmaster/minigolf', year: '2026', color: '#1f7a46', accent: '#ff6b4a', score: { name: '最佳总杆', lower: true, unit: '杆' }, mouse: '从球往后拖拽、松开击球',
  },
  {
    id: 'hop-twins', zh: '像素双子', en: 'Pixel Hop Twins', genre: '平台跳跃', players: '1 人', max: 1, tagline: '跳、收集、别踩空',
    desc: '八位机味道的横版平台跳跃。收集水晶、踩掉敌人、在时间用完前抵达终点，两个关卡等着你一口气通关。',
    controls: [['左摇杆 / 方向键', '左右移动'], ['✕', '跳跃（按住更高）'], ['Options', '暂停']],
    author: 'stm1978', license: 'MIT', repo: R + 'stm1978/retro-platformer', year: '2026', color: '#2b2c6b', accent: '#5ee0ff', score: { name: '最高分' },
  },
  {
    id: 'antigravity', zh: '反重力', en: 'Antigravity', genre: '太空生存', players: '1 人', max: 1, tagline: '贴着引力井的边缘滑行',
    desc: '驾驶飞船穿越扭曲空间的引力井，擦边越近得分越高。能量护盾能短暂推开奇点，但能量有限——把握时机比反应更重要。',
    controls: [['左摇杆 / 右摇杆', '移动飞船'], ['✕ / R2', '反重力护盾（按住）']],
    author: 'Divakar Singaravelu', license: 'MIT', repo: R + 'Divakarsingaravelu/antigravity-game', year: '2026', color: '#0b1238', accent: '#38e8ff', score: { name: '最高分' }, mouse: '移动鼠标控制飞船，按住左键开护盾',
  },
  {
    id: 'pitch-duel', zh: '球场决斗', en: 'Pitch Duel', genre: '足球', players: '1–2 人', max: 2, tagline: '一对一，各有一名门将',
    desc: '侧视角一对一足球：带球、倒钩、滑铲与头球，两分钟决出胜负，打平就点球大战。专家模式还有各国“超能力”。',
    controls: [['左摇杆', '跑动'], ['✕', '跳跃 / 头球'], ['□ / R2', '射门（专家模式按住蓄力）'], ['○', '滑铲（专家）'], ['△ / R1', '超能力（专家）'], ['Options', '暂停']],
    author: 'Matdata', license: 'MIT', repo: R + 'Matdata-eu/game-football-duel', year: '2026', color: '#143c26', accent: '#ffd257', score: { name: '单场进球' },
  },
  {
    id: 'q1k3', zh: '量子回廊', en: 'Q1K3', genre: '第一人称射击', players: '1 人', max: 1, tagline: '13KB 里的地牢枪战', picked: true,
    desc: '曾在 js13k 大赛惊艳全场的微型第一人称射击：动态光影、关节怪物与两张完整关卡，在幽暗的滑门设施里杀出一条路。',
    controls: [['左摇杆', '移动'], ['右摇杆', '视角'], ['R2 / □', '射击'], ['✕ / L2', '跳跃'], ['L1 / R1', '切换武器']],
    author: 'Dominic Szablewski (phoboslab)', license: 'MIT', repo: R + 'phoboslab/q1k3', year: '2021', color: '#4a2a12', accent: '#ffb02e', score: { name: '单局击杀' }, mouse: '全屏时移动鼠标转向、左键射击',
  },
  {
    id: '2048', zh: '2048', en: '2048', genre: '益智', players: '1 人', max: 1, tagline: '再滑一下就睡', picked: true,
    desc: '风靡全球的数字合并游戏原版。向四个方向滑动，让相同数字相撞合并，直到拼出 2048——然后继续挑战更大的数字。',
    controls: [['方向键 / 左摇杆', '滑动方块'], ['✕', '继续 / 再来一局'], ['△', '重新开始']],
    author: 'Gabriele Cirulli', license: 'MIT', repo: R + 'gabrielecirulli/2048', year: '2014', color: '#b98a4a', accent: '#edc22e', score: { name: '最高分' },
  },
  {
    id: 'radius-raid', zh: '半径突袭', en: 'Radius Raid', genre: '双摇杆射击', players: '1 人', max: 1, tagline: '四面八方，来者不善', picked: true,
    desc: '极简画风的太空竞技场射击。十三种敌人从所有方向涌来，拾取强化道具，用双摇杆在弹幕里跳舞。',
    controls: [['左摇杆', '移动'], ['右摇杆', '瞄准并自动开火'], ['R2 / ✕', '开火'], ['方向键 + ✕', '菜单选择'], ['Options', '暂停']],
    author: 'Jack Rugile', license: 'MIT', repo: R + 'jackrugile/radius-raid-js13k', year: '2013', color: '#1c1c22', accent: '#9dff5e', score: { name: '最高分' }, mouse: '鼠标瞄准、左键开火',
  },
  {
    id: 'tower', zh: '盖楼高手', en: 'Tower Game', genre: '休闲', players: '1 人', max: 1, tagline: '一键，把楼盖到云上', picked: true,
    desc: '吊车左右摇晃，看准时机放下每一层。对得越准楼越稳、分越高，三次失误大楼就此封顶。',
    controls: [['✕ / □ / R2', '放下楼层、开始'], ['✕（结束后）', '再来一局']],
    author: 'iamkun / BMQB, Inc', license: 'MIT', repo: R + 'iamkun/tower_game', year: '2018', color: '#3f8fb5', accent: '#ff5b3e', score: { name: '最高分' },
  },
  {
    id: 'trex', zh: '霸王龙快跑', en: 'T-Rex Runner', genre: '跑酷', players: '1 人', max: 1, tagline: '断网时的老朋友', picked: true,
    desc: 'Chromium 浏览器里那只著名的小恐龙，搬上大屏幕。跳过仙人掌、躲开翼龙，跑得越久速度越快，还会经历昼夜交替。',
    controls: [['✕ / 上', '跳跃（按住更高）'], ['下 / ○', '蹲下、快速落地']],
    author: 'The Chromium Authors / 牛さん（wayou）', license: 'BSD-3-Clause', repo: R + 'wayou/t-rex-runner', year: '2014', color: '#8a8f98', accent: '#ffffff', score: { name: '最高分' },
  },
  {
    id: 'astray', zh: '迷途', en: 'Astray', genre: '迷宫', players: '1 人', max: 1, tagline: '一束光，一颗球，一座迷宫', picked: true,
    desc: '推动铜球在砖墙迷宫中寻找出口。只有球身边的一小圈光亮，每走出一层，迷宫就更大一圈。',
    controls: [['左摇杆', '滚动小球（力度随幅度变化）'], ['方向键', '滚动小球']],
    author: 'Rye Terrell', license: 'Unlicense（公有领域）', repo: R + 'wwwtyro/Astray', year: '2012', color: '#3a221a', accent: '#ffb75a', score: { name: '到达关卡', unit: '关' },
  },
]
export const byId = (id: string) => GAMES.find((g) => g.id === id)!
export const fmtScore = (g: GameDef, v: number) => (g.score.lower && g.score.unit === '秒' ? `${v.toFixed(2)} 秒` : `${Math.round(v).toLocaleString('zh-CN')}${g.score.unit ? ' ' + g.score.unit : ''}`)
