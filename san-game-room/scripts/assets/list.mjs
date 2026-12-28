// 扫描材质与模型清单。全部为 CC0（Poly Haven、ambientCG），手部模型为 MIT（WebXR Input Profiles）。
// 每条：项目内名称 → { src: 来源站, id: 资源编号, res: 下载分辨率, size: 输出边长, m: 纹理一格对应的真实边长（米） }
export const TEX = {
  // —— 曼谷公寓 ——
  walnut: { src: 'ph', id: 'black_walnut_veneer_02', res: '2k', size: 2048 },
  floor: { src: 'ph', id: 'wood_floor', res: '2k', size: 2048 },
  cement: { src: 'acg', id: 'Concrete034', res: '2K', size: 2048 },
  paint: { src: 'acg', id: 'Plaster001', res: '1K', size: 1024 },
  sofa: { src: 'acg', id: 'Fabric030', res: '2K', size: 2048 },
  linen: { src: 'ph', id: 'rough_linen', res: '1k', size: 1024 },
  rug: { src: 'acg', id: 'Carpet016', res: '2K', size: 2048 },
  wool: { src: 'ph', id: 'caban', res: '1k', size: 1024 },
  knit: { src: 'acg', id: 'Fabric045', res: '1K', size: 1024 },
  brushed: { src: 'acg', id: 'Metal009', res: '1K', size: 1024 },
  grille: { src: 'acg', id: 'Fabric039', res: '1K', size: 512 },
  // —— 其他三套房间 ——
  oak: { src: 'ph', id: 'oak_veneer_01', res: '2k', size: 1024 },
  oakFloor: { src: 'ph', id: 'laminate_floor_03', res: '2k', size: 2048 },
  brick: { src: 'ph', id: 'red_brick_03', res: '1k', size: 1024 },
  leather: { src: 'acg', id: 'Leather026', res: '1K', size: 1024 },
  boucle: { src: 'ph', id: 'curly_teddy_natural', res: '1k', size: 1024 },
}
/** 夜景楼面：颜色 + 亮灯窗户 */
export const FACADE = ['Facade018B', 'Facade020B', 'Facade019B', 'Facade021B', 'Facade022B', 'Facade024B', 'Facade025B', 'Facade017', 'Facade013', 'Facade023B', 'Facade006', 'Facade012']
export const MODEL = { plant: { id: 'pachira_aquatica_01', res: '1k' }, vase: { id: 'ceramic_vase_01', res: '1k' } }
