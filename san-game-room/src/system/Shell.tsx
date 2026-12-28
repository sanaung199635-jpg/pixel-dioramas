// 系统外壳：开机动画、用户选择、顶部导航、主页、内容库、详情。
import { useEffect, useMemo, useState } from 'react'
import { GAMES, byId, fmtScore, type GameDef } from '../games/catalog'
import { artURL } from '../games/art'
import { back, go, room, setRoom, useRoom, type Screen } from '../core/store'
import { emptyStat, toggleFav, useProfile, deleteSave, saveBytes } from '../core/db'
import { useHub } from '../input/hub'
import { TROPHIES } from '../ach/trophies'
import { fmtBytes, fmtDate, fmtPlay, TZ } from '../core/util'
import { F, Layer, setFocus, useFocus } from './focus'
import { Btn, Icon } from '../ui/Icon'
import { confirm, play, sleep, shutdown, back2game } from './power'
import { Cup } from './bits'

/** 当前高亮的游戏，决定系统背景与电视投射到房间的颜色 */
export const hero = { id: 'racing' }

export function Bg({ id, dim = 0 }: { id: string; dim?: number }) {
  const [l, setL] = useState([id, ''])
  useEffect(() => { hero.id = id; setL((x) => (x[0] === id ? x : [id, x[0]])) }, [id])
  return (
    <div className="bg">
      {l[1] && <img key={'o' + l[1]} src={artURL(l[1])} alt="" />}
      <img key={l[0]} className="in" src={artURL(l[0])} alt="" />
      <div className="bg-shade" style={{ '--ac': byId(id).accent, '--co': byId(id).color, opacity: 1 } as any} />
      {dim > 0 && <div className="bg-dim" style={{ opacity: dim }} />}
    </div>
  )
}
export function Boot() {
  return (
    <div className="boot">
      <div className="boot-rings">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ animationDelay: `${i * 0.16}s` }} />)}</div>
      <svg className="boot-mark" viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"><path pathLength="1" d="M22 96C22 48 40 26 66 26h68c26 0 44 22 44 70 0 16-20 20-32 6l-16-20H70l-16 20C42 116 22 112 22 96z" /><path pathLength="1" d="M66 44v24M54 56h24M130 46v1M144 60v1" /></svg>
      <div className="boot-name">SAN GAME ROOM</div>
      <div className="boot-sub">家庭游戏系统 · 本机运行</div>
    </div>
  )
}
export function Avatar({ s = 64 }: { s?: number }) {
  const a = useProfile((p) => p.avatar), hue = [212, 340, 28, 150, 268, 46][a % 6]
  return <span className="ava" style={{ width: s, height: s, background: `linear-gradient(140deg,hsl(${hue} 90% 66%),hsl(${hue + 40} 80% 38%))` }}><svg viewBox="0 0 64 64" width={s} height={s}><path d="M44 22c-3-6-22-7-23 2-1 9 23 6 23 16 0 9-20 10-25 2" fill="none" stroke="#fff" strokeWidth="6.500" strokeLinecap="round" /></svg></span>
}
const clockFmt = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
export function Clock() {
  const [t, set] = useState(Date.now())
  useEffect(() => { const i = setInterval(() => set(Date.now()), 5000); return () => clearInterval(i) }, [])
  return <span className="num">{clockFmt.format(t)}</span>
}
export function Users() {
  const name = useProfile((p) => p.name)
  return (
    <Layer k="users" className="users">
      <Bg id="antigravity" dim={0.45} />
      <h1>欢迎回来</h1><p>选择用户以继续</p>
      <div className="users-row">
        <F id="u-san" auto className="user-card" onOk={() => setRoom({ user: name, screen: 'home', stack: [] })}><Avatar s={190} /><b>{name}</b><em>点击登录</em></F>
      </div>
      <div className="users-pow">
        <F id="u-sleep" className="pill" onOk={sleep}><Icon n="moon" />睡眠</F>
        <F id="u-off" className="pill" onOk={() => shutdown()}><Icon n="power" />关机</F>
      </div>
    </Layer>
  )
}
const TABS: [Screen, string, string][] = [['home', '主页', 'home'], ['library', '内容库', 'grid'], ['profile', '个人中心', 'trophy'], ['gallery', '相册', 'image'], ['settings', '设置', 'gear']]
export const tabStep = (d: number) => { const i = TABS.findIndex((t) => t[0] === room().screen), n = TABS[(Math.max(0, i) + d + TABS.length) % TABS.length][0]; setRoom({ screen: n, stack: [] }) }
export const tabKeys = { l1: () => tabStep(-1), r1: () => tabStep(1) }
export function Top() {
  const cur = useRoom((s) => s.screen), pads = useHub((s) => s.pads), joined = useHub((s) => s.joined)
  return (
    <div className="top">
      <Btn b="l1" />
      {TABS.map(([id, zh, ic]) => <F key={id} id={'t-' + id} className={'tab' + (cur === id ? ' cur' : '')} onOk={() => setRoom({ screen: id, stack: [] })}><Icon n={ic} s={30} /><span>{zh}</span></F>)}
      <Btn b="r1" />
      <i className="sp" />
      <F id="t-pads" className="tab pads" onOk={() => go('pads')} label="手柄管理">{[0, 1, 2, 3].map((i) => joined[i] && <span key={i} className={'pp p' + i}><Icon n="pad" s={34} /><small>{pads.some((p) => p.slot === i) ? '手柄' : '键盘'}</small></span>)}</F>
      <F id="t-me" className="tab me" onOk={() => setRoom({ screen: 'profile', stack: [] })} label="个人中心"><Avatar s={50} /></F>
      <Clock />
    </div>
  )
}
export function Hints({ list }: { list: [Parameters<typeof Btn>[0]['b'], string][] }) {
  const on = useRoom((s) => s.hints)
  return on ? <div className="hints">{list.map(([b, t]) => <span key={b + t}><Btn b={b} />{t}</span>)}</div> : null
}
const order = (recent: string[]) => [...recent.filter((id) => GAMES.some((g) => g.id === id)), ...GAMES.map((g) => g.id).filter((id) => !recent.includes(id))]
export const favToggle = (id: string) => toggleFav(id)

export function Home() {
  const p = useProfile(), ses = useRoom((s) => s.session)
  const list = useMemo(() => order(p.recent), [p.recent])
  const [sel, setSel] = useState(() => ses?.id ?? list[0])
  const g = byId(sel), st = p.stats[sel] ?? emptyStat(), run = ses?.id === sel, fav = p.favs.includes(sel)
  const tro = TROPHIES.filter((t) => t.game === sel)
  return (
    <Layer k="home" className="home" keys={tabKeys}>
      <Bg id={sel} />
      <Top />
      <div className="hero" key={sel} style={{ '--ac': g.accent } as any}>
        <h2>{g.en}{run && <i className="live">运行中</i>}</h2>
        <h1 className={g.zh.length > 6 ? 'long' : ''}>{g.zh}</h1>
        <p>{g.tagline}</p>
        <div className="meta"><span>{g.genre}</span><span>{g.players}</span><span>{fmtPlay(st.time)}</span>{st.best != null && <span>{g.score.name} {fmtScore(g, st.best)}</span>}{tro.length > 0 && <span><Icon n="trophy" s={24} />{tro.filter((t) => p.trophies[t.id]).length} / {tro.length}</span>}</div>
      </div>
      <div className="acts">
        <F id="h-play" className="btn main" onOk={() => (run ? back2game() : play(sel))}><Icon n="play" fill />{run ? '继续游戏' : g.max === 2 ? '单人游戏' : '开始游戏'}</F>
        {g.max === 2 && !run && <F id="h-duo" className="btn" onOk={() => play(sel, 2)}><Icon n="two" />双人游戏</F>}
        <F id="h-info" className="btn" onOk={() => go('detail', { detail: sel })}><Icon n="info" />详情</F>
        <F id="h-fav" className="btn icon" onOk={() => favToggle(sel)} label="收藏"><Icon n="heart" fill={fav} /></F>
      </div>
      <div className="shelf" data-scroll="x" data-margin="104">
        {list.map((id, i) => <Card key={id} g={byId(id)} auto={i === 0} live={ses?.id === id} fav={p.favs.includes(id)} onFocus={() => setSel(id)} />)}
        <F id="c-all" className="card more" onOk={() => setRoom({ screen: 'library', stack: ['home'] })}><span className="pic"><Icon n="grid" s={50} /></span><span className="nm"><b>全部内容</b></span></F>
      </div>
      <Hints list={[['a', '启动'], ['y', '详情'], ['x', '收藏'], ['ps', '快捷菜单']]} />
    </Layer>
  )
}
function Card({ g, live, fav, auto, onFocus }: { g: GameDef; live: boolean; fav: boolean; auto: boolean; onFocus(): void }) {
  const on = useFocus((s) => s.id === 'c-' + g.id)
  return (
    <F id={'c-' + g.id} auto={auto} className="card" style={{ '--ac': g.accent, '--co': g.color } as any} onFocus={onFocus} onOk={() => play(g.id)} onX={() => favToggle(g.id)} onY={() => go('detail', { detail: g.id })} label={g.zh}>
      <span className="pic"><img className="c-t" src={artURL(g.id, 'cover')} alt="" /><img className="c-w" src={artURL(g.id, 'wide')} alt="" />
        {live && <span className="bdg live">运行中</span>}{fav && <span className="bdg fv"><Icon n="heart" s={20} fill /></span>}</span>
      <span className="nm"><b>{g.zh}</b>{on && <small>{g.genre}</small>}</span>
    </F>
  )
}
const FILTERS: [string, string, (g: GameDef, p: { favs: string[]; recent: string[] }) => boolean][] = [
  ['all', '全部', () => true], ['fav', '收藏', (g, p) => p.favs.includes(g.id)], ['recent', '最近游玩', (g, p) => p.recent.includes(g.id)], ['duo', '双人', (g) => g.max === 2], ['pick', '自选开源', (g) => !!g.picked],
]
export function Library() {
  const p = useProfile(), ses = useRoom((s) => s.session), [f, setF] = useState('all'), [sel, setSel] = useState(p.recent[0] ?? 'racing')
  const flt = FILTERS.find((x) => x[0] === f)!, base = f === 'recent' ? p.recent.map(byId).filter(Boolean) : GAMES
  const list = base.filter((g) => flt[2](g, p))
  return (
    <Layer k="library" className="lib" back={back} keys={tabKeys}>
      <Bg id={sel} dim={0.62} />
      <Top />
      <div className="filters">{FILTERS.map(([id, zh, fn]) => <F key={id} id={'f-' + id} className={'pill' + (f === id ? ' cur' : '')} onOk={() => setF(id)}>{zh}<small className="num">{GAMES.filter((g) => fn(g, p)).length}</small></F>)}</div>
      <div className="grid" data-scroll="y" data-margin="70">
        {list.map((g, i) => {
          const st = p.stats[g.id]
          return (
            <F key={g.id} id={'g-' + g.id} auto={i === 0} className="gcard" style={{ '--ac': g.accent } as any} onFocus={() => setSel(g.id)} onOk={() => go('detail', { detail: g.id })} onX={() => favToggle(g.id)} onY={() => play(g.id)} label={g.zh}>
              <img src={artURL(g.id, 'cover')} alt="" />
              <span className="nm"><b>{g.zh}</b><small>{g.genre} · {st?.time ? fmtPlay(st.time) : g.players}</small></span>
              {ses?.id === g.id && <span className="bdg live">运行中</span>}{p.favs.includes(g.id) && <span className="bdg fv"><Icon n="heart" s={20} fill /></span>}
            </F>
          )
        })}
        {!list.length && <div className="empty"><Icon n={f === 'fav' ? 'heart' : 'clock'} s={64} /><b>{f === 'fav' ? '还没有收藏' : '还没有游玩记录'}</b><span>{f === 'fav' ? '在任意游戏上按 □ 即可收藏' : '启动一款游戏后会出现在这里'}</span></div>}
      </div>
      <Hints list={[['a', '详情'], ['y', '直接启动'], ['x', '收藏'], ['b', '返回']]} />
    </Layer>
  )
}
export function Detail() {
  const id = useRoom((s) => s.detail), ses = useRoom((s) => s.session), p = useProfile(), g = byId(id), st = p.stats[id] ?? emptyStat(), run = ses?.id === id
  const tro = TROPHIES.filter((t) => t.game === id), sc = p.scores.filter((s) => s.game === id), bytes = saveBytes(id)
  useEffect(() => { setFocus('d-play', true) }, [])
  return (
    <Layer k={'detail-' + id} className="detail" back={back} style={{ '--ac': g.accent } as any}>
      <Bg id={id} dim={0.3} />
      <div className="d-scroll" data-scroll="y" data-margin="160">
        <div className="d-head">
          <img className="d-cover" src={artURL(id, 'cover')} alt="" />
          <div>
            <div className="tags"><i>{g.genre}</i><i>{g.players}</i><i>{g.license}</i></div>
            <h1>{g.zh}</h1><h2>{g.en}</h2><p>{g.desc}</p>
            <div className="acts in">
              <F id="d-play" auto className="btn main" onOk={() => (run ? back2game() : play(id))}><Icon n="play" fill />{run ? '继续游戏' : g.max === 2 ? '单人游戏' : '开始游戏'}</F>
              {g.max === 2 && <F id="d-duo" className="btn" onOk={() => play(id, 2)}><Icon n="two" />双人游戏</F>}
              <F id="d-fav" className="btn" onOk={() => favToggle(id)}><Icon n="heart" fill={p.favs.includes(id)} />{p.favs.includes(id) ? '已收藏' : '收藏'}</F>
              {bytes > 0 && <F id="d-del" className="btn" onOk={() => confirm('删除游戏存档？', `将删除《${g.zh}》保存在本机的 ${fmtBytes(bytes)} 存档，此操作无法撤销。`, '删除', () => deleteSave(id), true)}><Icon n="trash" />删除存档</F>}
            </div>
          </div>
        </div>
        <div className="d-cols">
          <F id="d-ctl" className="panel"><h3><Icon n="pad" />操作说明</h3><dl>{g.controls.map(([k, v]) => <div key={k + v}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{g.mouse && <p className="note">鼠标（全屏时可用）：{g.mouse}</p>}</F>
          <div className="d-side">
            <F id="d-stat" className="panel"><h3><Icon n="clock" />游玩记录</h3><div className="kv"><span>累计时间<b>{fmtPlay(st.time)}</b></span><span>启动次数<b className="num">{st.launches}</b></span><span>{g.score.name}<b>{st.best != null ? fmtScore(g, st.best) : '—'}</b></span><span>上次游玩<b>{st.last ? fmtDate(st.last) : '—'}</b></span></div>
              {sc.length > 0 && <ol className="mini">{sc.slice(0, 3).map((s, i) => <li key={i}><span>{fmtScore(g, s.value)}</span><small>{fmtDate(s.at)}</small></li>)}</ol>}</F>
            <F id="d-tro" className="panel"><h3><Icon n="trophy" />成就</h3>{tro.map((t) => <div key={t.id} className={'tro' + (p.trophies[t.id] ? '' : ' no')}><Cup t={t.tier} /><span><b>{t.zh}</b><small>{t.desc}</small></span></div>)}</F>
          </div>
        </div>
        <F id="d-src" className="panel src"><h3><Icon n="book" />来源与许可</h3><p>作者 {g.author} · {g.license} · {g.repo.replace('https://', '')}<br />本机独立部署，已移除统计、外部请求与自带配乐；完整许可证见“设置 → 开源致谢”。</p></F>
      </div>
      <Hints list={[['a', '确定'], ['b', '返回']]} />
    </Layer>
  )
}
