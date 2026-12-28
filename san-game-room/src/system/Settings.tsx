// 系统设置、存储管理、备份、开源致谢
import { useEffect, useState } from 'react'
import { DEFAULTS, FPV, back, go, setRoom, toast, useRoom } from '../core/store'
import { GAMES } from '../games/catalog'
import { deleteSave, emptyProfile, exportBackup, importBackup, patchProfile, saveBytes, useProfile, useShots } from '../core/db'
import { ORDER, TIERS, useQuality } from '../core/quality'
import { download, fmtBytes, pickFile, TZ } from '../core/util'
import { F, Layer, setFocus } from './focus'
import { Icon } from '../ui/Icon'
import { Act, Pick, Slide, Toggle } from './bits'
import { Bg, Hints, Top, tabKeys } from './Shell'
import { confirm, restart, shutdown, sleep } from './power'
import { LIBS, type Lib } from './credits'

export const ENVS: ['bangkok' | 'white' | 'cyber' | 'wood', string][] = [['bangkok', '曼谷高层夜景公寓'], ['white', '极简白色科技展示厅'], ['cyber', '赛博朋克电竞房'], ['wood', '温馨木质家庭游戏房']]
export const COLORS: ['white' | 'black' | 'red' | 'blue' | 'clear', string, string][] = [['white', '经典白', '#f2f3f5'], ['black', '午夜黑', '#1b1d22'], ['red', '星云红', '#b3202e'], ['blue', '冰川蓝', '#6fb7de'], ['clear', '透明探索版', 'linear-gradient(135deg,#ffffff66,#9fd0ff33)']]
const SEC: [string, string, string][] = [['gfx', '画面与性能', 'speed'], ['tv', '电视与输入源', 'tv'], ['sound', '声音', 'volume'], ['pad', '手柄与键盘', 'pad'], ['look', '主机外观', 'palette'], ['room', '房间', 'sofa'], ['store', '存储管理', 'save'], ['backup', '数据与备份', 'download'], ['sys', '系统与电源', 'power'], ['about', '关于', 'info'], ['credits', '开源致谢', 'book']]
export function Settings() {
  const [sec, setSec] = useState('gfx'), r = useRoom(), q = useQuality()
  return (
    <Layer k="settings" className="sett" keys={tabKeys} back={back}>
      <Bg id="radius-raid" dim={0.7} />
      <Top />
      <div className="s-list" data-scroll="y" data-margin="40">{SEC.map(([id, zh, ic], i) => <F key={id} id={'ss-' + id} auto={i === 0} className={'srow' + (sec === id ? ' cur' : '')} onFocus={() => setSec(id)} onOk={() => setSec(id)}><Icon n={ic} s={34} />{zh}</F>)}</div>
      <div className="rows s-main" data-scroll="y" data-margin="70" key={sec}>
        {sec === 'gfx' && <>
          <Pick id="q-tier" label="画质档位" hint="标准 / 高画质 / 超高画质 / 摄影级，影响 3D 房间" icon="speed" v={q.tier} set={(v) => q.set({ tier: v, auto: false, scale: 1 })} list={ORDER.map((t) => [t, TIERS[t].zh])} />
          <Toggle id="q-auto" label="动态分辨率" hint="帧率不足时自动降低渲染分辨率与档位" icon="speed" v={q.auto} set={(v) => q.set({ auto: v })} />
          <Pick id="q-res" label="游戏渲染分辨率" hint="下次启动游戏时生效；4K 适合高性能显卡" icon="tv" v={r.gameRes} set={(v) => setRoom({ gameRes: v })} list={[[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']]} />
          <Toggle id="q-motion" label="减少动态效果" hint="关闭镜头漂移与界面缩放动画" icon="film" v={r.reduceMotion} set={(v) => setRoom({ reduceMotion: v })} />
          <Pick id="q-fpv" label="第一人称" hint="沙发视角：纯净画面、双手握持，或只显示手柄" icon="pad" v={r.fpv} set={(v) => setRoom({ fpv: v })} list={FPV} />
          <Toggle id="q-sway" label="呼吸与手腕微动" hint="关闭后镜头与双手完全静止；游戏运行时镜头始终静止" icon="orbit" v={r.sway} set={(v) => setRoom({ sway: v })} />
          <div className="info">房间实时帧率 <b className="num">{q.fps}</b> FPS · 绘制调用 <b className="num">{q.calls}</b> · 三角形 <b className="num">{(q.tris / 1000).toFixed(0)}k</b> · 渲染倍率 <b className="num">{Math.round(q.scale * 100)}%</b></div>
        </>}
        {sec === 'tv' && <>
          <Pick id="tv-size" label="屏幕尺寸" icon="tv" v={r.tvSize} set={(v) => setRoom({ tvSize: v })} list={[[55, '55 英寸'], [65, '65 英寸'], [85, '85 英寸']]} />
          <Pick id="tv-mount" label="安装方式" icon="tv" v={r.tvMount} set={(v) => setRoom({ tvMount: v })} list={[['stand', '桌面底座'], ['wall', '壁挂']]} />
          <Slide id="tv-b" label="屏幕亮度" icon="sun" v={r.tvBright} min={0.2} set={(v) => setRoom({ tvBright: v })} />
          <Pick id="tv-mode" label="画面模式" icon="palette" v={r.tvMode} set={(v) => setRoom({ tvMode: v })} list={[['standard', '标准'], ['game', '游戏'], ['cinema', '电影'], ['vivid', '鲜艳']]} />
          <Pick id="tv-in" label="输入源" hint="主机连接在 HDMI 1；切走后可用电视遥控面板切回" icon="input" v={r.tvInput} set={(v) => setRoom({ tvInput: v })} list={[['HDMI 1', 'HDMI 1 · 主机'], ['HDMI 2', 'HDMI 2'], ['HDMI 3', 'HDMI 3'], ['电视', '电视']]} />
        </>}
        {sec === 'sound' && <>
          <Slide id="s-vol" label="主音量" hint="同时控制系统音效与游戏音量" icon="volume" v={r.volume} set={(v) => setRoom({ volume: v })} />
          <Toggle id="s-ui" label="界面音效" icon="volume" v={r.uiSound} set={(v) => setRoom({ uiSound: v })} />
          <Toggle id="s-amb" label="风扇与光驱底噪" icon="volume" v={r.ambience} set={(v) => setRoom({ ambience: v })} />
          <div className="info">所有系统音效均由程序实时合成；游戏自带配乐已全部移除，只保留玩法音效。</div>
        </>}
        {sec === 'pad' && <>
          <Act id="k-pads" label="手柄管理" hint="玩家分配、加入 / 退出、映射" icon="pad" onOk={() => go('pads')}><Icon n="right" /></Act>
          <Act id="k-test" label="手柄测试" icon="speed" onOk={() => go('padtest')}><Icon n="right" /></Act>
          <Toggle id="k-vib" label="振动" icon="pad" v={r.vibration} set={(v) => setRoom({ vibration: v })} />
          <Slide id="k-dz" label="摇杆死区" icon="orbit" v={r.deadzone} min={0} max={0.4} step={0.02} set={(v) => setRoom({ deadzone: v })} />
          <Toggle id="k-pause" label="断开或切到后台时自动暂停" icon="pause" v={r.autoPause} set={(v) => setRoom({ autoPause: v })} />
          <Toggle id="k-hint" label="显示按键提示" icon="help" v={r.hints} set={(v) => setRoom({ hints: v })} />
        </>}
        {sec === 'look' && <>
          <div className="swatches">{COLORS.map(([id, zh, c]) => <F key={id} id={'co-' + id} className={'swatch' + (r.color === id ? ' cur' : '')} onOk={() => setRoom({ color: id })}><i style={{ background: c }} />{zh}</F>)}</div>
          <Pick id="lk-pose" label="摆放方式" icon="layers" v={r.pose} set={(v) => setRoom({ pose: v })} list={[['vertical', '竖放'], ['horizontal', '横放']]} />
          <Act id="lk-tear" label="拆解主机" hint="查看每一个内部零件" icon="chip" onOk={() => setRoom({ view: 'teardown', teardownOf: 'console' })}><Icon n="right" /></Act>
        </>}
        {sec === 'room' && <>
          <Pick id="rm-env" label="房间" icon="sofa" v={r.env} set={(v) => setRoom({ env: v })} list={ENVS} />
          <Pick id="rm-time" label="时间" icon="moon" v={r.time} set={(v) => setRoom({ time: v })} list={[['day', '白天'], ['dusk', '黄昏'], ['night', '夜晚']]} />
          <Slide id="rm-rgb" label="氛围灯亮度" icon="lamp" v={r.rgbLevel} set={(v) => setRoom({ rgbLevel: v })} />
          <Slide id="rm-lamp" label="室内灯亮度" icon="lamp" v={r.lampLevel} set={(v) => setRoom({ lampLevel: v })} />
          <div className="swatches s">{['#4d7dff', '#9b5cff', '#ff4fa3', '#ff5a3c', '#ffb14a', '#5dff9b', '#39e6ff', '#ffffff'].map((c) => <F key={c} id={'rgb-' + c} className={'swatch' + (r.rgb === c ? ' cur' : '')} onOk={() => setRoom({ rgb: c, rgbFlow: false })} label={'氛围灯颜色 ' + c}><i style={{ background: c }} /></F>)}</div>
          <Toggle id="rm-flow" label="氛围灯彩虹流动" icon="palette" v={r.rgbFlow} set={(v) => setRoom({ rgbFlow: v })} />
          <Act id="rm-reset" label="恢复家具摆放" icon="move" onOk={() => { setRoom({ offsets: {} }); toast('已恢复默认摆放', 'move') }} />
        </>}
        {sec === 'store' && <Storage />}
        {sec === 'backup' && <Backup />}
        {sec === 'sys' && <>
          <div className="info">用户 <b>{useProfile.getState().name}</b> · 语言 <b>简体中文</b> · 时区 <b>{TZ}（UTC+7）</b></div>
          <Toggle id="sy-intro" label="启动网页时跳过开场动画" icon="film" v={r.skipIntro} set={(v) => setRoom({ skipIntro: v })} />
          <Act id="sy-replay" label="重播开场动画" hint="约 60 秒，可随时跳过" icon="film" onOk={() => setRoom({ intro: true, introT: 0, introPlaying: true, introRate: 1 })}><Icon n="play" /></Act>
          <Act id="sy-sleep" label="睡眠" hint="保留当前游戏进度，状态灯变为橙色" icon="moon" onOk={sleep} />
          <Act id="sy-re" label="重新启动" icon="restart" onOk={restart} />
          <Act id="sy-off" label="关机" icon="power" onOk={() => shutdown()} />
          <Act id="sy-def" label="恢复默认设置" hint="不影响存档、成就与截图" icon="restart" onOk={() => confirm('恢复默认设置？', '画面、声音、房间与手柄偏好会回到初始值；存档、成就和截图不受影响。', '恢复', () => { setRoom({ ...DEFAULTS }); toast('已恢复默认设置', 'check') })} />
        </>}
        {sec === 'about' && <div className="about">
          <h2>SAN GAME ROOM</h2><p>版本 1.0 · 个人学习作品</p>
          <p>本项目与索尼互动娱乐没有任何关联。PlayStation、PS5、DualSense 是索尼互动娱乐的商标，这里仅用于描述外观参考与手柄兼容性；所有模型、界面、图标、音效均为原创绘制或程序合成，没有使用任何官方固件、素材或录音。</p>
          <p>全部数据只保存在这台电脑的浏览器里，不联网、不统计、不需要账号。</p>
          <Act id="ab-help" label="操作指南" icon="help" onOk={() => setRoom({ panel: 'help' })}><Icon n="right" /></Act>
        </div>}
        {sec === 'credits' && <Credits />}
      </div>
      <Hints list={[['a', '确定'], ['dpad', '左右调整'], ['b', '返回']]} />
    </Layer>
  )
}
function Storage() {
  const p = useProfile(), shots = useShots((s) => s.list), [est, setEst] = useState<StorageEstimate>({})
  useEffect(() => { void navigator.storage?.estimate?.().then(setEst) }, [p.saves, shots.length])
  const l = GAMES.filter((g) => p.saves[g.id] && Object.keys(p.saves[g.id]).length)
  return <>
    <div className="info">浏览器已用 <b>{fmtBytes(est.usage ?? 0)}</b> / 可用约 <b>{fmtBytes(est.quota ?? 0)}</b> · 截图 <b className="num">{shots.length}</b> 张共 <b>{fmtBytes(shots.reduce((a, s) => a + s.blob.size, 0))}</b></div>
    {l.map((g) => <Act key={g.id} id={'st-' + g.id} label={g.zh} hint="游戏存档" icon="save" onOk={() => confirm('删除游戏存档？', `将删除《${g.zh}》的本机存档，此操作无法撤销。`, '删除', () => deleteSave(g.id), true)}>{fmtBytes(saveBytes(g.id))}<Icon n="trash" /></Act>)}
    {!l.length && <div className="info">还没有游戏存档。游戏写入进度后会出现在这里。</div>}
  </>
}
function Backup() {
  const exp = async (withShots: boolean) => { download(await exportBackup(withShots), `san-game-room-备份-${new Date().toISOString().slice(0, 10)}.json`); toast('备份已导出', 'download') }
  const imp = async () => {
    const f = await pickFile('.json,application/json')
    if (!f) return
    confirm('导入备份？', `将用 “${f.name}” 覆盖当前的统计、成就、收藏与游戏存档；截图会合并到相册。`, '导入', async () => { try { const n = await importBackup(await f.text()); toast(`导入完成${n ? `，恢复 ${n} 张截图` : ''}`, 'check') } catch (e) { toast((e as Error).message, 'x') } })
  }
  return <>
    <div className="info">存档、成就、统计保存在本机浏览器的 IndexedDB 中。清除浏览器数据会一并删除，建议定期导出备份。</div>
    <Act id="bk-exp" label="导出备份" hint="统计、成就、收藏、游戏存档与设置" icon="download" onOk={() => void exp(false)} />
    <Act id="bk-full" label="导出完整备份（含截图）" icon="image" onOk={() => void exp(true)} />
    <Act id="bk-imp" label="导入备份" icon="upload" onOk={() => void imp()} />
    <Act id="bk-clr" label="清空全部本机数据" hint="统计、成就、收藏与游戏存档；截图保留" icon="trash" onOk={() => confirm('清空全部本机数据？', '统计、成就、收藏、排行榜与所有游戏存档都会被永久删除，无法撤销。建议先导出备份。', '清空', () => { patchProfile(emptyProfile()); toast('已清空', 'trash') }, true)} />
  </>
}
export function Credits() {
  const [lic, setLic] = useState<null | { t: string; x: string }>(null)
  const open = async (t: string, url: string) => { setLic({ t, x: '正在读取…' }); try { const r = await fetch(url); setLic({ t, x: r.ok ? await r.text() : '读取失败：' + r.status }) } catch (e) { setLic({ t, x: '读取失败：' + (e as Error).message }) } }
  return <>
    <div className="info">以下游戏均来自 GitHub，以原许可证在本机独立部署。改动：增加手柄适配与暂停接口，字体与依赖本地化，移除统计、外部请求和全部自带配乐。按 ✕ 查看许可证原文。</div>
    {GAMES.map((g) => <Act key={g.id} id={'cr-' + g.id} label={`${g.zh} · ${g.en}`} hint={`${g.author} · ${g.repo.replace('https://github.com/', '')}`} onOk={() => void open(g.en, `games/${g.id}/LICENSE`)}>{g.license}</Act>)}
    <h3 className="sub">素材与依赖库</h3>
    {LIBS.map((l: Lib) => <Act key={l.name} id={'lb-' + l.name} label={l.name} hint={l.by} onOk={() => l.file ? void open(l.name, l.file) : setLic({ t: l.name, x: l.note ?? l.license })}>{l.license}</Act>)}
    {lic && <Layer k="lic" className="sheet lic" back={() => setLic(null)}><h2>{lic.t}</h2><LicText x={lic.x} /><div className="acts in"><F id="lic-close" auto className="btn" onOk={() => { setLic(null); setFocus(null) }}><Icon n="check" />关闭</F></div></Layer>}
  </>
}
function LicText({ x }: { x: string }) { return <pre data-scroll="y">{x}</pre> }
