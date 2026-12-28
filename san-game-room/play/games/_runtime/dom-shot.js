/* 将 DOM 画成画布：克隆节点 + 内联计算样式 → SVG foreignObject → <img> → canvas。
 * 不依赖同源 iframe，可在 sandbox（不透明源）里使用；系统界面截图也用它。 */
(function (root) {
  'use strict'
  const PROPS = ('display position left top right bottom width height min-width min-height max-width max-height margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left box-sizing overflow-x overflow-y ' +
    'flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-content align-self justify-content justify-items justify-self order row-gap column-gap grid-template-columns grid-template-rows grid-auto-rows grid-auto-columns grid-auto-flow grid-column-start grid-column-end grid-row-start grid-row-end float clear vertical-align ' +
    'color font-family font-size font-weight font-style font-stretch font-variant-numeric line-height letter-spacing word-spacing text-align text-indent text-transform text-decoration-line text-decoration-color text-shadow white-space-collapse text-wrap-mode word-break overflow-wrap text-overflow direction ' +
    'background-color background-image background-size background-position-x background-position-y background-repeat background-clip background-origin border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius border-collapse border-spacing ' +
    'box-shadow opacity visibility transform transform-origin translate rotate scale filter backdrop-filter mix-blend-mode clip-path mask-image mask-size mask-position mask-repeat z-index object-fit object-position list-style-type aspect-ratio outline-width outline-style outline-color outline-offset ' +
    'fill fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity stop-color stop-opacity -webkit-text-fill-color -webkit-text-stroke-width -webkit-text-stroke-color -webkit-background-clip image-rendering').split(' ')
  const data = new Map()
  const toData = (url) => {
    if (!url || url.slice(0, 5) === 'data:') return Promise.resolve(url)
    if (!data.has(url)) data.set(url, fetch(url).then((r) => r.blob()).then((b) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(''); f.readAsDataURL(b) })).catch(() => ''))
    return data.get(url)
  }
  const inlineUrls = async (v, base) => {
    const m = [...v.matchAll(/url\((["']?)(.*?)\1\)/g)]
    for (const x of m) if (!/^(data:|#)/.test(x[2])) v = v.replace(x[0], 'url("' + (await toData(new URL(x[2], base || document.baseURI).href)) + '")')
    return v
  }
  async function fonts() {
    let out = ''
    const walk = async (sheet) => {
      let rules
      try { rules = sheet.cssRules } catch (e) { return }
      for (const r of rules) {
        if (r.styleSheet) await walk(r.styleSheet)
        else if (r.constructor.name === 'CSSFontFaceRule') {
          const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '')
          if (![...document.fonts].some((f) => f.status === 'loaded' && f.family.replace(/["']/g, '') === fam)) continue
          out += '@font-face{font-family:"' + fam + '";font-weight:' + (r.style.getPropertyValue('font-weight') || 'normal') + ';font-style:' + (r.style.getPropertyValue('font-style') || 'normal') + ';src:' + (await inlineUrls(r.style.getPropertyValue('src').split(',')[0], sheet.href)) + '}'
        }
      }
    }
    for (const s of document.styleSheets) await walk(s)
    return out
  }
  async function domToCanvas(el, o) {
    const W = o.width, H = o.height, scale = o.scale || 1, jobs = [], css = [], skip = o.filter
    let n = 0
    const styleText = (cs) => { let t = ''; for (const p of PROPS) { const v = cs.getPropertyValue(p); if (v) t += p + ':' + v + ';' } return t }
    const copy = (src) => {
      if (src.nodeType === 3) return document.createTextNode(src.data)
      if (src.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|LINK|IFRAME|HEAD)$/.test(src.tagName)) return null
      if (skip && !skip(src)) return null
      const cs = getComputedStyle(src)
      if (cs.display === 'none') return null
      const svg = src.namespaceURI === 'http://www.w3.org/2000/svg'
      const c = src.tagName === 'CANVAS' ? document.createElement('img') : src.cloneNode(false)
      if (src.tagName === 'CANVAS') { try { c.src = src.toDataURL() } catch (e) { return null } }
      for (const a of [...c.attributes]) if (/^on|^class$|^autofocus$/.test(a.name) || (!svg && a.name === 'id')) c.removeAttribute(a.name)
      let st = styleText(cs) + 'transition:none;animation:none;'
      // 亚像素取整会让刚好放得下的文字 / 浮动块换行：单行文字禁止换行，收缩宽度的盒子放宽一点
      if (!svg) {
        const text = [...src.childNodes].some((k) => k.nodeType === 3 && k.data.trim())
        if (text && src.offsetHeight && src.offsetHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) < 1.7 * (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3)) st += 'text-wrap-mode:nowrap;'
        if ((cs.float !== 'none' || cs.display === 'inline-block') && (text || [...src.children].some((k) => getComputedStyle(k).display === 'inline-block'))) st += 'width:' + (parseFloat(cs.width) + 1) + 'px;'
      }
      if (/url\(/.test(st)) jobs.push(inlineUrls(st).then((v) => c.setAttribute('style', v)))
      c.setAttribute('style', st)
      if (src.tagName === 'IMG') { c.removeAttribute('srcset'); c.removeAttribute('loading'); jobs.push(toData(src.currentSrc || src.src).then((v) => { c.src = v })) }
      if (/^(INPUT|TEXTAREA)$/.test(src.tagName)) c.setAttribute('value', src.value)
      if (!svg) for (const ps of ['::before', '::after']) {
        const p = getComputedStyle(src, ps), ct = p.content
        if (ct && ct !== 'none' && ct !== 'normal') { const k = 'q' + ++n; c.classList.add(k); css.push('.' + k + ps + '{content:' + ct + ';' + styleText(p) + '}') }
      }
      for (const k of src.childNodes) { const x = copy(k); if (x) c.appendChild(x) }
      // 滚动偏移：用负外边距补偿
      if (src.scrollTop || src.scrollLeft) { const w = document.createElement('div'); w.setAttribute('style', 'display:contents'); for (const k of c.children) if (k.style) k.style.translate = -src.scrollLeft + 'px ' + -src.scrollTop + 'px' }
      return c
    }
    const c = copy(el)
    if (!c) return Object.assign(document.createElement('canvas'), { width: W * scale, height: H * scale })
    c.style.transform = 'none'; c.style.position = 'absolute'; c.style.left = c.style.top = '0'; c.style.margin = '0'; c.style.width = W + 'px'; c.style.height = H + 'px'
    if (o.transparent) c.style.background = 'none'
    await Promise.all(jobs)
    const wrap = document.createElementNS('http://www.w3.org/1999/xhtml', 'div')
    wrap.setAttribute('style', 'position:relative;width:' + W + 'px;height:' + H + 'px;overflow:hidden' + (o.transparent || el !== document.body ? '' : ';background:' + getComputedStyle(document.documentElement).background.replace(/"/g, "'")))
    const sty = document.createElementNS('http://www.w3.org/1999/xhtml', 'style')
    sty.textContent = (await fonts()) + css.join('')
    wrap.append(sty, c)
    const xml = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W * scale + '" height="' + H * scale + '" viewBox="0 0 ' + W + ' ' + H + '"><foreignObject width="100%" height="100%">' + new XMLSerializer().serializeToString(wrap).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '') + '</foreignObject></svg>'
    const img = new Image()
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('SVG 渲染失败')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml) })
    if (img.decode) await img.decode().catch(() => {})
    const out = document.createElement('canvas')
    out.width = Math.round(W * scale); out.height = Math.round(H * scale)
    out.getContext('2d').drawImage(img, 0, 0, out.width, out.height)
    return out
  }
  root.domShot = { domToCanvas }
})(window)
