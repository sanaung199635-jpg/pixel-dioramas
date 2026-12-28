// 界面与 3D 共用的纯数据（不依赖 three.js，保证首屏代码体积）。
export type BodyColor = 'black' | 'silver' | 'midnight'
export const BODY: Record<BodyColor, { zh: string; en: string; body: string; dark: string; logo: string; css: string; rough: number }> = {
  black: { zh: '深空黑', en: 'Space Black', body: '#38373a', dark: '#2c2b2e', logo: '#a3a2a8', css: '#3a393d', rough: 0.47 },
  silver: { zh: '银色', en: 'Silver', body: '#dfe0e3', dark: '#c6c7ca', logo: '#ffffff', css: '#d9dadd', rough: 0.42 },
  midnight: { zh: '午夜色', en: 'Midnight', body: '#3a4559', dark: '#2d3648', logo: '#8391ab', css: '#2b3446', rough: 0.45 },
}

export const INTRO_LEN = 43
export const CAPTIONS: [number, number, string, string][] = [
  [0.8, 3.2, '一切，从一颗芯片开始。', 'It begins with a chip.'],
  [3.8, 7.6, '数百个零件，各就其位。', 'Every component, in motion.'],
  [9, 14.4, '精密，由内而外。', 'Precision, inside out.'],
  [16, 22.4, '每一步，都恰到好处。', 'Assembled with intent.'],
  [23.6, 27.6, '一体成型。', 'One seamless body.'],
  [28.4, 32.8, '从每个角度，都经得起凝视。', 'Crafted from every angle.'],
  [33.8, 37.4, '现在，唤醒它。', 'Now, wake it up.'],
]
