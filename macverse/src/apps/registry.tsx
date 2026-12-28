import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

export type AppId =
  | 'finder' | 'safari' | 'notes' | 'calculator' | 'photos' | 'music' | 'calendar' | 'clock' | 'terminal' | 'settings' | 'appstore' | 'vscode' | 'paint' | 'quicktime' | 'textedit' | 'activity' | 'maps' | 'trash'
  | 'reminders' | 'g2048' | 'mines' | 'pomodoro' | 'weather' | 'piano'
export interface AppProps { win: string; props: Record<string, any> }
export interface AppDef {
  id: AppId; zh: string; en: string; w: number; h: number; minW: number; minH: number
  /** 允许多窗口 */
  multi?: boolean
  /** 应用商店扩展 */
  ext?: boolean
  /** 自绘标题栏 */
  bar?: boolean
  cat: string
  info?: { zh: string; en: string; size: number; rate: number; by: string; feats: [string, string][] }
  C: LazyExoticComponent<ComponentType<AppProps>>
}
const L = (f: () => Promise<any>, k: string) => lazy(() => f().then((m) => ({ default: m[k] })))
const D = (id: AppId, zh: string, en: string, size: [number, number, number, number], C: AppDef['C'], o: Partial<AppDef> = {}): AppDef => ({ id, zh, en, w: size[0], h: size[1], minW: size[2], minH: size[3], C, cat: 'system', ...o })

export const APPS: AppDef[] = [
  D('finder', '访达', 'Finder', [920, 550, 620, 320], L(() => import('./Finder'), 'Finder'), { multi: true, bar: true }),
  D('safari', 'Safari 浏览器', 'Safari', [1080, 690, 560, 380], L(() => import('./Safari'), 'Safari'), { bar: true }),
  D('notes', '备忘录', 'Notes', [980, 580, 800, 360], L(() => import('./Notes'), 'Notes'), { bar: true }),
  D('calculator', '计算器', 'Calculator', [248, 400, 248, 380], L(() => import('./Calculator'), 'Calculator'), { bar: true }),
  D('photos', '照片', 'Photos', [960, 620, 600, 380], L(() => import('./Photos'), 'Photos'), { bar: true }),
  D('music', '音乐', 'Music', [960, 600, 640, 400], L(() => import('./Music'), 'Music'), { bar: true }),
  D('calendar', '日历', 'Calendar', [940, 640, 640, 460], L(() => import('./Calendar'), 'Calendar'), { bar: true }),
  D('clock', '时钟', 'Clock', [700, 520, 520, 420], L(() => import('./Clock'), 'Clock'), { bar: true }),
  D('terminal', '终端', 'Terminal', [720, 440, 380, 220], L(() => import('./Terminal'), 'Terminal'), { multi: true }),
  D('settings', '系统设置', 'System Settings', [800, 600, 640, 420], L(() => import('./Settings'), 'Settings'), { bar: true }),
  D('appstore', 'App Store', 'App Store', [980, 640, 680, 420], L(() => import('./AppStore'), 'AppStore'), { bar: true }),
  D('vscode', 'VS Code 编辑器', 'VS Code', [1120, 700, 640, 380], L(() => import('./VSCode'), 'VSCode'), { bar: true }),
  D('paint', '画图', 'Paint', [940, 640, 620, 420], L(() => import('./Paint'), 'Paint')),
  D('quicktime', 'QuickTime 播放器', 'QuickTime Player', [820, 520, 460, 300], L(() => import('./QuickTime'), 'QuickTime')),
  D('textedit', '文本编辑', 'TextEdit', [680, 520, 420, 280], L(() => import('./TextEdit'), 'TextEdit'), { multi: true }),
  D('activity', '活动监视器', 'Activity Monitor', [800, 560, 600, 400], L(() => import('./Activity'), 'Activity'), { bar: true }),
  D('maps', '地图', 'Maps', [980, 640, 560, 380], L(() => import('./Maps'), 'Maps'), { bar: true }),
  D('trash', '废纸篓', 'Trash', [720, 460, 480, 300], L(() => import('./Trash'), 'Trash'), { bar: true }),
  D('reminders', '待办事项', 'Reminders', [560, 520, 420, 320], L(() => import('./extras'), 'Reminders'), { ext: true, bar: true, cat: 'productivity', info: { zh: '简洁的清单，勾掉每一件小事。', en: 'A simple list for every little thing.', size: 4.2, rate: 4.8, by: 'MacVerse Labs', feats: [['新增、勾选、删除事项', 'Add, tick and remove items'], ['重要标记与自动保存', 'Flagging with autosave']] } }),
  D('pomodoro', '番茄钟', 'Pomodoro', [360, 440, 320, 400], L(() => import('./extras'), 'Pomodoro'), { ext: true, bar: true, cat: 'productivity', info: { zh: '25 分钟专注，5 分钟休息。', en: '25 minutes of focus, 5 of rest.', size: 2.1, rate: 4.7, by: 'MacVerse Labs', feats: [['可调整专注与休息时长', 'Adjustable focus and break'], ['完成后系统通知', 'Notifies when done']] } }),
  D('weather', '天气', 'Weather', [560, 560, 420, 420], L(() => import('./extras'), 'Weather'), { ext: true, bar: true, cat: 'lifestyle', info: { zh: '查看曼谷及全球城市的实时天气。', en: 'Live weather for Bangkok and beyond.', size: 6.8, rate: 4.6, by: 'Open-Meteo data', feats: [['实时温度与七日预报', 'Live conditions, 7-day forecast'], ['需要联网，数据来自 Open-Meteo', 'Online, data from Open-Meteo']] } }),
  D('g2048', '2048', '2048', [420, 560, 380, 520], L(() => import('./extras'), 'Game2048'), { ext: true, bar: true, cat: 'games', info: { zh: '滑动方块，合成 2048。', en: 'Slide tiles and reach 2048.', size: 1.4, rate: 4.9, by: 'MacVerse Arcade', feats: [['方向键操作，可用 3D 键盘玩', 'Arrow keys, works with the 3D keyboard'], ['自动保存最高分', 'Keeps your best score']] } }),
  D('mines', '扫雷', 'Minesweeper', [420, 520, 380, 460], L(() => import('./extras'), 'Mines'), { ext: true, bar: true, cat: 'games', info: { zh: '经典扫雷，首次点按必定安全。', en: 'The classic. First click is always safe.', size: 1.2, rate: 4.5, by: 'MacVerse Arcade', feats: [['三种难度', 'Three difficulties'], ['右键插旗', 'Right-click to flag']] } }),
  D('piano', '钢琴', 'Piano', [760, 340, 560, 300], L(() => import('./extras'), 'Piano'), { ext: true, bar: true, cat: 'music', info: { zh: '用鼠标或键盘弹奏的合成钢琴。', en: 'A synth piano for mouse and keyboard.', size: 1.8, rate: 4.7, by: 'MacVerse Labs', feats: [['两个八度与四种音色', 'Two octaves, four voices'], ['录音与回放', 'Record and play back']] } }),
]
const MAP = new Map(APPS.map((a) => [a.id, a]))
export const appOf = (id: AppId | string) => MAP.get(id as AppId)!
