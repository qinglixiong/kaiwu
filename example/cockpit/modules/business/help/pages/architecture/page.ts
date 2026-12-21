/**
 * 页面导航声明：地基架构手册。
 * id = 目录名 architecture；path /help/architecture 为前缀页，子项是本作用域下的架构方面叶子。
 */
import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

const aspect = (id: string, order: number, title: string, scope: 'architecture') => ({
  id,
  title: `${String(order).padStart(2, '0')} ${title}`,
  path: `/help/${scope}/${id}`,
  children: [],
})

export const page: ModulePageDeclaration = {
  title: '地基架构手册',
  path: '/help/architecture',
  match: 'prefix',
  navDefaultOpen: true,
  children: [
    aspect('topic-overview', 1, '总览与落点', 'architecture'),
    aspect('topic-asset', 8, '新增地基资产', 'architecture'),
    aspect('topic-adapter', 9, '新增服务适配器', 'architecture'),
    aspect('topic-api', 11, '新增接口与权限', 'architecture'),
    aspect('topic-data', 12, '新增数据表与实体', 'architecture'),
    aspect('topic-deploy', 13, '新增部署目标与运行形态', 'architecture'),
    aspect('topic-perf', 14, '性能分面：页面打开与数据加载', 'architecture'),
  ],
}
