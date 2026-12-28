import { useState } from 'react'
import { History, FlaskConical, Trash2 } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx } from '../machine/context'
import { useData, useMenus, useT, useWinKeys } from '../os/hooks'
import { evaluate, fmt } from './calc'
import { Bar, IconBtn } from './ui'

const BASIC = ['C', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '=']
const SCI = ['(', ')', 'x²', 'xʸ', 'sin', 'cos', 'tan', '√', 'asin', 'acos', 'atan', '∛', 'ln', 'log', 'x!', '1/x', 'π', 'e', 'Ans', 'deg']
const SCIW = 480

export function Calculator({ win }: AppProps) {
  const t = useT(), { os } = useCtx()
  const [ex, setEx] = useState('')
  const [res, setRes] = useState<string | null>(null)
  const [err, setErr] = useState(false)
  const [sci, setSci] = useData('calc-sci', false)
  const [deg, setDeg] = useData('calc-deg', true)
  const [hist, setHist] = useData<{ e: string; r: string }[]>('calc-hist', [])
  const [show, setShow] = useState(false)
  const live = ex && !res ? evaluate(ex, deg) : null
  const ans = hist[0]?.r ?? '0'

  const press = (k: string) => {
    setErr(false)
    const fresh = res !== null, base = fresh ? (/^[+−×÷^%]|²|ʸ|!/.test(k) ? res! : '') : ex
    const put = (s: string) => { setRes(null); setEx(base + s) }
    switch (k) {
      case 'C': setEx(''); setRes(null); return
      case '⌫': if (fresh) { setRes(null); setEx('') } else setEx(ex.replace(/(?:a?(?:sin|cos|tan)|ln|log|sqrt|cbrt|√|∛)\($|.$/, '')); return
      case '=': {
        if (!ex || fresh) return
        const v = evaluate(ex.replace(/∛/g, 'cbrt'), deg)
        if (v === null) { setErr(true); return }
        const r = fmt(v); setRes(r.replace(/,/g, '')); setHist((h) => [{ e: ex, r: r.replace(/,/g, '') }, ...h].slice(0, 50)); return
      }
      case '±': { const s = fresh ? res! : ex, m = s.match(/(?:\(−([\d.]+)\)|([\d.]+))$/); setRes(null); if (!m) { setEx(s + '(−'); return } setEx(s.slice(0, m.index) + (m[1] ?? `(−${m[2]})`)); return }
      case 'x²': return put('^2')
      case 'xʸ': return put('^')
      case 'x!': return put('!')
      case '1/x': { const s = fresh ? res! : ex; setRes(null); setEx(s ? `1÷(${s})` : '1÷('); return }
      case 'Ans': return put(ans.startsWith('-') ? `(${ans})` : ans)
      case 'deg': setDeg(!deg); return
      case '.': { const last = base.split(/[^\d.]/).pop()!; if (last.includes('.')) return; return put(last ? '.' : '0.') }
    }
    if (/^(a?(sin|cos|tan)|ln|log|√|∛)$/.test(k)) return put(k + '(')
    if (/^[+−×÷]$/.test(k)) { if (!base && k !== '−') return; setRes(null); setEx(/[+−×÷]$/.test(base) ? base.slice(0, -1) + k : base + k); return }
    put(k)
  }
  useWinKeys(win, (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) { if (e.code === 'KeyC') { navigator.clipboard?.writeText(res ?? ex).catch(() => {}); e.preventDefault() } return }
    const m: Record<string, string> = { '*': '×', '/': '÷', '-': '−', Enter: '=', '=': '=', Backspace: '⌫', Delete: 'C', c: 'C', ',': '.', '^': 'xʸ', '!': 'x!', s: 'sin', p: 'π' }
    const k = m[e.key] ?? (/^[\d.+%()e]$/.test(e.key) ? e.key : null)
    if (k) { e.preventDefault(); press(k) }
  })
  const toggle = () => { const s = !sci; setSci(s); os.getState().patch(win, { w: s ? SCIW : 248 }) }
  useMenus(win, [{ label: t('显示', 'View'), items: () => [{ label: t('基础', 'Basic'), checked: !sci, on: () => sci && toggle() }, { label: t('科学', 'Scientific'), checked: sci, on: () => !sci && toggle() }, { sep: true }, { label: t('历史记录', 'History'), checked: show, on: () => setShow(!show) }] }])
  const label = (k: string) => (k === 'deg' ? (deg ? 'DEG' : 'RAD') : k === 'C' && !ex ? 'AC' : k)
  const shown = res !== null ? fmt(parseFloat(res)) : ex || '0'
  return (
    <div className={`calc ${sci ? 'sci' : ''}`}>
      <Bar><i className="grow" /><IconBtn label={t('历史记录', 'History')} on={show} onClick={() => setShow(!show)}><History size={15} /></IconBtn><IconBtn label={t('科学计算', 'Scientific')} on={sci} onClick={toggle}><FlaskConical size={15} /></IconBtn></Bar>
      <output className="calc-d" aria-live="polite"><small>{err ? t('表达式有误', 'Invalid expression') : res !== null ? ex + ' =' : live !== null && /[^\d.]/.test(ex) ? '= ' + fmt(live) : '\u00a0'}</small><b style={{ fontSize: Math.max(17, Math.min(44, ((sci ? 440 : 210) / Math.max(5, shown.length)) * 1.720)) }}>{shown}</b></output>
      <div className="calc-k">{sci && <div className="calc-s">{SCI.map((k) => <button key={k} onMouseDown={(e) => e.preventDefault()} onClick={() => press(k)}>{label(k)}</button>)}</div>}
        <div className="calc-b">{BASIC.map((k) => <button key={k} aria-label={k === '⌫' ? t('退格', 'Backspace') : k} className={/[÷×−+=]/.test(k) ? 'op' : /[C±%]/.test(k) ? 'fn' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => press(k)}>{label(k)}</button>)}</div></div>
      {show && <div className="calc-h"><header><b>{t('历史记录', 'History')}</b><IconBtn label={t('清空历史', 'Clear history')} disabled={!hist.length} onClick={() => setHist([])}><Trash2 size={14} /></IconBtn></header><div className="scroll">{hist.map((h, i) => <button key={i} onClick={() => { setEx(h.e); setRes(h.r); setShow(false) }}><small>{h.e}</small><b>{fmt(parseFloat(h.r))}</b></button>)}{!hist.length && <p className="none">{t('还没有计算记录', 'No history yet')}</p>}</div></div>}
    </div>
  )
}
