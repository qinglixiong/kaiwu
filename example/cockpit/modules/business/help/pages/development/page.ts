/**
 * 页面导航声明：项目开发手册。
 * id = 目录名 development；path /help/development 为前缀页，子项是交付项目里的新增落点。
 */
import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

const aspect = (id: string, order: number, title: string, scope: 'development') => ({
  id,
  title: `${String(order).padStart(2, '0')} ${title}`,
  path: `/help/${scope}/${id}`,
  children: [],
})

export const page: ModulePageDeclaration = {
  title: '项目开发手册',
  path: '/help/development',
  match: 'prefix',
  navDefaultOpen: true,
  children: [
    aspect('topic-project', 2, '新增项目', 'development'),
    aspect('topic-module', 3, '新增模块', 'development'),
    aspect('topic-page', 4, '新增页面', 'development'),
    aspect('topic-nav', 5, '导航与标签模型', 'development'),
    aspect('topic-template', 6, '新增页面模板', 'development'),
    aspect('topic-component', 7, '新增组件', 'development'),
  ],
}
