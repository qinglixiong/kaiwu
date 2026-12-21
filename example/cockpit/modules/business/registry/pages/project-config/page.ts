/** 页面导航声明：项目配置（隐藏页，从项目表行操作进入）。id = 目录名 project-config。 */
import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

export const page: ModulePageDeclaration = { title: '项目配置', path: '/projects', icon: 'settings', hidden: true, match: 'prefix' }
