/**
 * 帮助文档模块（业务分区）：驾驶舱全局一份的原子知识树，按三个作用域分册。
 *
 * 模块身份住这里；页面住 pages/<id>/（id = 目录名），生成器装配成完整 manifest。
 * 导航三级：模块「帮助文档」› 作用域页面（地基架构手册 / 项目开发手册 / 操作指南与排障）
 * › 各方面叶子。正文按 /help/<scope>/<atomId> 读；AI 走 action=help 读整棵树与作用域元数据。
 * 不按具体项目隔离——其他业务项目是 API 读者，不在各自项目里复制；旧 /help/<atomId> 由隐藏兼容页重定向。
 */

import type { ModuleDeclaration } from '@kernel/domain/module.ts'
import {
  HELP_SCOPE_IDS,
  HELP_SCOPES,
  helpScopeInfo,
  helpScopePath,
  legacyHelpScopeForTopic,
  type HelpScope,
} from '../../../shared/domain/help-scopes.ts'

export const module: ModuleDeclaration = {
  id: 'help',
  title: '帮助文档',
  order: 20,
  icon: 'info',
  navDefaultOpen: true,
  /**
   * 旧帮助地址的标签归属：/help 与 /help/<atomId> 在首个渲染前就解析成对应作用域页的标签，
   * 避免隐藏兼容页在标签栏留下「帮助文档旧入口」。
   */
  resolveTab(path: string) {
    if (path === '/help') {
      const first = HELP_SCOPES[0]
      return first ? { id: helpScopePath(first.id), title: first.title, path: helpScopePath(first.id), mode: 'switch' as const } : null
    }
    if (!path.startsWith('/help/')) return null
    const segment = path.slice('/help/'.length).split('/').filter(Boolean)[0] ?? ''
    if (!segment || HELP_SCOPE_IDS.includes(segment as HelpScope)) return null
    const scope = legacyHelpScopeForTopic(segment)
    const info = helpScopeInfo(scope)
    return { id: helpScopePath(scope), title: info.title, path: helpScopePath(scope), mode: 'switch' as const }
  },
}