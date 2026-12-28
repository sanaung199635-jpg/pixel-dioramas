// 安全的表达式求值器（递归下降），不使用 eval。
export function evaluate(src: string, deg = true): number | null {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, '(pi)').replace(/√/g, 'sqrt').replace(/,/g, '').toLowerCase()
  const tk = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+|[-+*/^()%!]/g)
  if (!tk || tk.join('') !== s.replace(/\s+/g, '')) return null
  let i = 0
  const K = deg ? Math.PI / 180 : 1
  const F: Record<string, (x: number) => number> = {
    sin: (x) => trig(Math.sin(x * K)), cos: (x) => trig(Math.cos(x * K)), tan: (x) => { const c = trig(Math.cos(x * K)); return c === 0 ? NaN : tidy(Math.sin(x * K) / c) },
    asin: (x) => Math.asin(x) / K, acos: (x) => Math.acos(x) / K, atan: (x) => Math.atan(x) / K, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    ln: Math.log, log: Math.log10, sqrt: Math.sqrt, cbrt: Math.cbrt, exp: Math.exp, abs: Math.abs,
  }
  const add = (): number => { let v = mul(); while (tk[i] === '+' || tk[i] === '-') { const o = tk[i++], r = mul(); v = o === '+' ? v + r : v - r } return v }
  const mul = (): number => {
    let v = unary()
    for (;;) {
      const o = tk[i]
      if (o === '*' || o === '/') { i++; const r = unary(); v = o === '*' ? v * r : v / r }
      else if (o === '(' || (o && /^[a-z]/.test(o))) v *= unary() // 隐式乘法 2π、3(4)
      else return v
    }
  }
  const unary = (): number => { if (tk[i] === '-') { i++; return -unary() } if (tk[i] === '+') { i++; return unary() } return pow() }
  const pow = (): number => { const b = post(); if (tk[i] === '^') { i++; return Math.pow(b, unary()) } return b }
  const post = (): number => { let v = atom(); while (tk[i] === '%' || tk[i] === '!') { v = tk[i++] === '%' ? v / 100 : fact(v) } return v }
  const atom = (): number => {
    const o = tk[i++]
    if (o == null) throw 0
    if (o === '(') { const v = add(); if (tk[i] === ')') i++; else if (i < tk.length) throw 0; return v }
    if (/^[\d.]/.test(o)) return parseFloat(o)
    if (o === 'pi') return Math.PI
    if (o === 'e') return Math.E
    if (F[o]) return F[o](tk[i] === '(' ? atom() : unary())
    throw 0
  }
  try { const v = add(); if (i !== tk.length || !Number.isFinite(v)) return null; return tidy(v) } catch { return null }
}
const tidy = (v: number) => (Number.isFinite(v) ? parseFloat(v.toPrecision(14)) + 0 : v)
const trig = (v: number) => (Math.abs(v) < 1e-15 ? 0 : tidy(v))
const fact = (n: number) => { if (n < 0 || !Number.isInteger(n) || n > 170) return NaN; let r = 1; for (let k = 2; k <= n; k++) r *= k; return r }
export function fmt(n: number) {
  if (Math.abs(n) >= 1e12 || (n !== 0 && Math.abs(n) < 1e-7)) return n.toExponential(6).replace(/\.?0+e/, 'e')
  const [a, b] = String(parseFloat(n.toPrecision(12))).split('.')
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : '')
}
