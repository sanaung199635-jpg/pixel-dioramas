// 个人中心（总览 / 成就 / 排行榜 / 时间统计）与截图相册
import { useEffect, useMemo, useState } from 'react'
import { GAMES, byId, fmtScore } from '../games/catalog'
import { artURL } from '../games/art'
import { back } from '../core/store'
import { delShot, patchProfile, totalTime, useProfile, useShots, type Shot } from '../core/db'
import { TIER_ZH, TROPHIES, type Tier } from '../ach/trophies'
import { dayKey, download, fmtDate, fmtPlay } from '../core/util'
import { F, Layer } from './focus'
import { Icon } from '../ui/Icon'
import { Cup } from './bits'
import { Avatar, Bg, Hints, Top, tabKeys } from './Shell'
import { confirm } from './power'

const PTS: Record<Tier, number> = { bronze: 15, silver: 40, gold: 100, platinum: 300 }
const SECT: [string, string, string][] = [['tro', '成就', 'trophy'], ['board', '本地排行榜', 'list'], ['time', '时间统计', 'clock']]
export function Profile() {
  const p = useProfile(), [tab, setTab] = useState('tro')
  const got = TROPHIES.filter((t) => p.trophies[t.id]), pts = got.reduce((a, t) => a + PTS[t.tier], 0), lv = 1 + Math.floor(Math.sqrt(pts / 12)), need = 12 * lv * lv, prev = 12 * (lv - 1) ** 2
  return (
    <Layer k="profile" className="prof" back={back} keys={tabKeys}>
      <Bg id="neon-rumble" dim={0.78} />
      <Top />
      <div className="p-side">
        <Avatar s={150} /><h1>{p.name}</h1>
        <div className="lvl"><b className="num">Lv.{lv}</b><span className="sl"><i style={{ width: `${((pts - prev) / (need - prev)) * 100}%` }} /></span><small className="num">{pts} / {need}</small></div>
        <div className="cups">{(['platinum', 'gold', 'silver', 'bronze'] as Tier[]).map((t) => <span key={t}><Cup t={t} s={52} /><b className="num">{got.filter((x) => x.tier === t).length}</b><small>{TIER_ZH[t]}</small></span>)}</div>
        <div className="kv"><span>累计游玩<b>{fmtPlay(totalTime(p))}</b></span><span>玩过的游戏<b className="num">{GAMES.filter((g) => p.stats[g.id]?.launches).length} / {GAMES.length}</b></span><span>已完成关卡<b className="num">{Object.values(p.stats).reduce((a, s) => a + s.levels, 0)}</b></span></div>
        <F id="p-ava" className="pill" onOk={() => patchProfile({ avatar: (p.avatar + 1) % 6 })}><Icon n="palette" />更换头像颜色</F>
      </div>
      <div className="p-tabs">{SECT.map(([id, zh, ic], i) => <F key={id} id={'ps-' + id} auto={i === 0} className={'pill' + (tab === id ? ' cur' : '')} onOk={() => setTab(id)}><Icon n={ic} />{zh}</F>)}</div>
      <div className="p-main" data-scroll="y" data-margin="80">
        {tab === 'tro' && TROPHIES.map((t) => {
          const at = p.trophies[t.id], pr = t.progress?.(p)
          return <F key={t.id} id={'tr-' + t.id} className={'trow' + (at ? '' : ' no')}><Cup t={t.tier} s={64} /><span className="lb"><b>{t.zh}</b><small>{t.desc}{t.game ? ` · ${byId(t.game).zh}` : ''}</small>{!at && pr && <span className="sl"><i style={{ width: `${Math.min(100, (pr[0] / pr[1]) * 100)}%` }} /></span>}</span><span className="vl">{at ? <><Icon n="check" />{fmtDate(at)}</> : pr ? <span className="num">{Math.min(pr[0], pr[1])} / {pr[1]}</span> : '未解锁'}</span></F>
        })}
        {tab === 'board' && GAMES.map((g) => {
          const l = p.scores.filter((s) => s.game === g.id)
          return <F key={g.id} id={'bd-' + g.id} className="brow"><img src={artURL(g.id, 'cover')} alt="" /><span className="lb"><b>{g.zh}</b><small>{g.score.name}</small></span><ol>{l.length ? l.slice(0, 5).map((s, i) => <li key={i}><i className="num">{i + 1}</i>{fmtScore(g, s.value)}<small>{fmtDate(s.at)}</small></li>) : <li className="none">还没有成绩</li>}</ol></F>
        })}
        {tab === 'time' && <Times />}
      </div>
      <Hints list={[['a', '切换'], ['b', '返回']]} />
    </Layer>
  )
}
function Times() {
  const p = useProfile()
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => dayKey(Date.now() - i * 864e5)), [])
  const l = GAMES.map((g) => ({ g, s: p.stats[g.id] })).filter((x) => x.s?.time).sort((a, b) => b.s.time - a.s.time)
  return <>
    <F id="tm-week" className="panel"><h3><Icon n="clock" />最近 7 天</h3><div className="week">{days.map((d, i) => <span key={d}><small>{i === 0 ? '今天' : i === 1 ? '昨天' : d.slice(5).replace('-', '/')}</small><b>{p.days[d] ? fmtPlay(p.days[d]) : '—'}</b></span>)}</div></F>
    {l.map(({ g, s }) => <F key={g.id} id={'tm-' + g.id} className="brow t"><img src={artURL(g.id, 'cover')} alt="" /><span className="lb"><b>{g.zh}</b><small>启动 {s.launches} 次 · 上次 {fmtDate(s.last)}</small></span><span className="vl">{fmtPlay(s.time)}</span></F>)}
    {!l.length && <div className="empty"><Icon n="clock" s={64} /><b>还没有游玩时间</b><span>只统计游戏真正运行、没有暂停的时间</span></div>}
  </>
}
const urls = new Map<string, string>()
const url = (s: Shot) => { if (!urls.has(s.id)) urls.set(s.id, URL.createObjectURL(s.blob)); return urls.get(s.id)! }
export function Gallery() {
  const list = useShots((s) => s.list), [open, setOpen] = useState<string | null>(null), cur = list.find((s) => s.id === open)
  useEffect(() => { if (open && !cur) setOpen(null) }, [open, cur])
  const del = (s: Shot) => confirm('删除这张截图？', '删除后无法恢复。', '删除', () => { void delShot(s.id); setOpen(null) }, true)
  const save = (s: Shot) => download(s.blob, `SAN-${s.from}-${new Date(s.at).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`)
  return (
    <Layer k="gallery" className="lib" back={back} keys={tabKeys}>
      <Bg id="avalanche" dim={0.8} />
      <Top />
      <div className="filters"><h1>截图相册</h1><span className="cnt num">{list.length} 张</span></div>
      <div className="grid shots" data-scroll="y" data-margin="70">
        {list.map((s, i) => <F key={s.id} id={'s-' + s.id} auto={i === 0} className="scard" onOk={() => setOpen(s.id)} onX={() => save(s)} onY={() => del(s)}><img src={url(s)} alt="" /><span className="nm"><b>{s.from}</b><small>{fmtDate(s.at)} · {s.w}×{s.h}</small></span></F>)}
        {!list.length && <div className="empty"><Icon n="camera" s={64} /><b>相册是空的</b><span>按手柄的“创建”键（键盘 1）截取电视画面，或用底部工具栏拍摄房间</span></div>}
      </div>
      <Hints list={[['a', '查看'], ['x', '下载'], ['y', '删除'], ['b', '返回']]} />
      {cur && <Layer k="shot-view" className="viewer" back={() => setOpen(null)} keys={{ left: () => step(-1), right: () => step(1) }}>
        <img src={url(cur)} alt="" />
        <div className="acts in"><F id="v-save" auto className="btn" onOk={() => save(cur)}><Icon n="download" />下载 PNG</F><F id="v-del" className="btn" onOk={() => del(cur)}><Icon n="trash" />删除</F><F id="v-close" className="btn" onOk={() => setOpen(null)}><Icon n="x" />关闭</F></div>
      </Layer>}
    </Layer>
  )
  function step(d: number) { const i = list.findIndex((s) => s.id === open), n = list[i + d]; if (n) setOpen(n.id) }
}
