/* Starter Kit Racing：原生手柄（左摇杆转向、R2 油门、L2 刹车/倒车）；补充 ✕ 油门、□ 刹车与方向键转向 */
Room.define({
  fps: 0,
  map: { du: 'KeyW', a: 'KeyW', x: 'KeyS', dd: 'KeyS', dl: 'KeyA', dr: 'KeyD' },
  nativePad: true,
  dom: true,
  state: () => (window.__racing ? 'playing' : 'loading'),
})
