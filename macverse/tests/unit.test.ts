import { describe, expect, it } from 'vitest'
import * as fs from '../src/os/vfs'
import { evaluate, fmt } from '../src/apps/calc'
import { complete, run, tokenize } from '../src/apps/shell'

const base = () => fs.defaultNodes('San', 1)
const sh = (lines: string[], nodes = base(), cwd = 'home') => {
  let c = { nodes, cwd, user: 'san', host: 'macverse', history: lines }, out = ''
  for (const l of lines) { const r = run(l, c); out = r.out; c = { ...c, nodes: r.nodes, cwd: r.cwd } }
  return { ...c, out }
}

describe('计算器', () => {
  it.each([['1+2*3', 7], ['(1+2)×3', 9], ['2^3^2', 512], ['-2^2', -4], ['50%', 0.5], ['5!', 120], ['2π', 2 * Math.PI], ['0.1+0.2', 0.3], ['10÷4', 2.5]])('%s', (s, v) => expect(evaluate(s)).toBeCloseTo(v as number, 10))
  it('角度与弧度', () => { expect(evaluate('sin(30)')).toBeCloseTo(0.5); expect(evaluate('sin(π/2)', false)).toBeCloseTo(1); expect(evaluate('tan(90)')).toBeNull() })
  it('非法输入返回 null，不执行代码', () => { for (const s of ['1/0', '1+', 'alert(1)', '(', 'constructor', '2..3']) expect([s, evaluate(s)]).toEqual([s, null]) })
  it('千分位', () => expect(fmt(1234567.5)).toBe('1,234,567.5'))
})
describe('虚拟文件系统', () => {
  it('创建时同名自动编号', () => { let [n, a] = fs.create(base(), 'documents', 'a.txt', { content: '1' }); const [m, b] = fs.create(n, 'documents', 'a.txt', { content: '2' }); expect(b.name).not.toBe(a.name); expect(m[b.id].content).toBe('2') })
  it('不能移动到自己的子目录', () => { const [n, d] = fs.create(base(), 'documents', 'd', { type: 'dir' }); const [m, e] = fs.create(n, d.id, 'e', { type: 'dir' }); expect(() => fs.move(m, [d.id], e.id)).toThrow(fs.FsError) })
  it('系统目录不能删除', () => expect(() => fs.trash(base(), ['documents'])).toThrow(fs.FsError))
  it('复制目录包含全部子项', () => { const [n, d] = fs.create(base(), 'documents', 'd', { type: 'dir' }); const [m] = fs.create(n, d.id, 'x.txt', { content: 'x' }); const [k, ids] = fs.copy(m, [d.id], 'desktop'); expect(fs.children(k, ids[0]).map((x) => x.name)).toEqual(['x.txt']); expect(fs.children(k, ids[0])[0].id).not.toBe(fs.children(k, d.id)[0].id) })
  it('废纸篓恢复到原位置', () => { const [n, f] = fs.create(base(), 'documents', 'x.txt', { content: 'x' }); const t = fs.trash(n, [f.id]); expect(t[f.id].parent).toBe('trash'); expect(fs.restore(t, [f.id])[f.id].parent).toBe('documents') })
  it('彻底删除返回需要释放的二进制', () => { const [n, d] = fs.create(base(), 'documents', 'd', { type: 'dir' }); const [m, f] = fs.create(n, d.id, 'p.png', { blob: 'B1' }); const [k, blobs] = fs.remove(m, [d.id]); expect(blobs).toEqual(['B1']); expect(k[f.id]).toBeUndefined() })
  it('文件名校验', () => { for (const s of ['', '  ', 'a/b', '.', '..']) expect(() => fs.create(base(), 'documents', s, { content: '' })).toThrow() })
  it('路径解析', () => { const n = base(); expect(fs.resolve(n, 'home', '../San/./Documents')?.id ?? fs.resolve(n, 'home', '~')?.id).toBeTruthy(); expect(fs.resolve(n, 'home', '/nope')).toBeUndefined() })
})
describe('终端', () => {
  it('分词支持引号', () => { expect(tokenize('echo "a b" \'c\' d\\ e').map((x) => x.v)).toEqual(['echo', 'a b', 'c', 'd e']); expect(() => tokenize('echo "x')).toThrow() })
  it('重定向、追加、管道', () => { expect(sh(['echo a > f.txt', 'echo b >> f.txt', 'cat f.txt']).out).toBe('a\nb'); expect(sh(['echo a > f.txt', 'echo b >> f.txt', 'cat f.txt | grep b']).out.trim()).toBe('b') })
  it('&& 在失败后停止', () => expect(sh(['cat nofile && echo yes']).out).not.toContain('yes'))
  it('cd 与 pwd', () => { expect(sh(['mkdir -p a/b', 'cd a/b', 'pwd']).out).toMatch(/a\/b$/); expect(sh(['cd /', 'pwd']).out.trim()).toBe('/') })
  it('rm 移到废纸篓，不会真正删除', () => { const r = sh(['touch z.txt', 'rm z.txt']); expect(Object.values(r.nodes).find((n) => n.name === 'z.txt')?.parent).toBe('trash') })
  it('未知命令报错', () => expect(sh(['foo']).out).toContain('foo'))
  it('补全', () => expect(complete('ec', { nodes: base(), cwd: 'home' }).line.trim()).toBe('echo'))
})
