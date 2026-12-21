/**
 * 资产层类目（地基词汇，不是某个项目的业务）。
 * 资产库演示面与项目的资产模块共用这一份，避免同一份类目两处各写一遍。
 */

export const ASSET_TYPES = [
  { id: 'tokens', title: '令牌', icon: 'palette', blurb: '颜色、字号、间距的唯一来源。' },
  { id: 'themes', title: '主题', icon: 'sun', blurb: '同一套令牌的不同气质。' },
  { id: 'primitives', title: '原语', icon: 'grid', blurb: '按钮/面/行的基础几何。' },
  { id: 'components', title: '组件', icon: 'palette', blurb: '可组合的界面零件。' },
  { id: 'recipes', title: '配方', icon: 'layers', blurb: '由组件拼成的常用区块。' },
  { id: 'layouts', title: '布局', icon: 'grid', blurb: '页面级骨架与导航位置。' },
  { id: 'shell', title: '外壳', icon: 'panelLeftOpen', blurb: '整站框架的视觉契约。' },
  { id: 'page-templates', title: '页面模板', icon: 'file', blurb: '列表页/表单页的整页起点。' },
] as const

export type AssetType = (typeof ASSET_TYPES)[number]
