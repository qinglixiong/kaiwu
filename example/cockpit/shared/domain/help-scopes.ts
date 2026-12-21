/**
 * 帮助中心的三个作用域：每本手册一页，挂在「帮助文档」模块下。
 * 作用域属于内容结构事实，同时提供界面分组与公开接口标记，不依赖具体项目。
 */
export type HelpScope = 'architecture' | 'development' | 'operations'

export interface HelpScopeInfo {
  id: HelpScope
  /** 侧栏页面标题 */
  title: string
  /** 这一本手册回答什么问题 */
  description: string
}

export const HELP_SCOPES: readonly HelpScopeInfo[] = [
  {
    id: 'architecture',
    title: '地基架构手册',
    description: '看全局结构、地基资产、服务适配器、接口与权限、数据表、部署目标和性能分面：通用底座的标准做法与检查点。',
  },
  {
    id: 'development',
    title: '项目开发手册',
    description: '在交付项目里新增项目、模块、页面、页面模板与组件：目录落点、运作链路和验收标准。',
  },
  {
    id: 'operations',
    title: '操作指南与排障',
    description: '改完之后的统一验收命令、门禁报红定位和性能问题排查路径。',
  },
] as const

export const HELP_SCOPE_IDS: readonly HelpScope[] = HELP_SCOPES.map((item) => item.id)

export const DEFAULT_HELP_SCOPE: HelpScope = 'architecture'

export function isHelpScope(value: unknown): value is HelpScope {
  return typeof value === 'string' && HELP_SCOPE_IDS.includes(value as HelpScope)
}

export function helpScopeInfo(id: HelpScope): HelpScopeInfo {
  return HELP_SCOPES.find((item) => item.id === id) ?? HELP_SCOPES[0]!
}

/** 页面路由前缀：一个作用域一页，方面叶子挂在它下面。 */
export function helpScopePath(id: HelpScope): string {
  return `/help/${id}`
}

export function helpTopicPath(id: HelpScope, topicId: string): string {
  return `${helpScopePath(id)}/${topicId}`
}

/** 默认十三个主题的作用域归属；旧库缺 scope 或旧地址解析时使用，常态以原子上的 scope 为准。 */
export const HELP_TOPIC_SCOPES: Record<string, HelpScope> = {
  'topic-overview': 'architecture',
  'topic-project': 'development',
  'topic-module': 'development',
  'topic-page': 'development',
  'topic-template': 'development',
  'topic-component': 'development',
  'topic-asset': 'architecture',
  'topic-adapter': 'architecture',
  'topic-check': 'operations',
  'topic-api': 'architecture',
  'topic-data': 'architecture',
  'topic-deploy': 'architecture',
  'topic-perf': 'architecture',
}

export function legacyHelpScopeForTopic(topicId: string): HelpScope {
  return HELP_TOPIC_SCOPES[topicId] ?? DEFAULT_HELP_SCOPE
}
