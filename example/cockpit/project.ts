/**
 * 项目声明：驾驶舱（开发主控台，也是第一个交付项目）。
 * 项目只带自己的分区、模块与页面；地基（内核/组件/构建/部署）始终是同一份，不复制进来。
 * 项目本身不设登记表：projects/ 下合规目录即项目（开发入口自动发现）；交付入口按 shell.config.ts 的 apps 挂载。门禁校验目录与 id 一致。
 */

import type { ProjectManifest } from '@kernel/domain/module.ts'

export const project: ProjectManifest = {
  id: 'cockpit',
  title: '驾驶舱',
  icon: 'folder',
  defaultRoute: '/',
  order: 10,
  /** 全局服务端应用壳：/api.node.js、登录会话与驾驶舱控制台 API。 */
  appShell: true,
}

export const manifest = project
