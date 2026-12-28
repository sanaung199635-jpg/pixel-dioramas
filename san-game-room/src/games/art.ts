// 游戏封面：十五张同一间“摄影棚”里拍的微缩场景，由 dev/art/ 建模、scripts/art.mjs 路径追踪渲染成静态图。
// cover 竖版 3:4（底部留空给标题）；wide 卡片宽版 16:9；hero 主页大图 1920×1080（左侧与底部留给文字）。
export type ArtKind = 'cover' | 'wide' | 'hero'
export const artURL = (id: string, kind: ArtKind = 'hero') => `${import.meta.env.BASE_URL}art/${id}-${kind}.webp`
