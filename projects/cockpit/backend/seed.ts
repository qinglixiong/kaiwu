/** 驾驶舱种子数据（从原 server.ts 与原 shared/data 内化，零平台依赖）。 */
import { createHash } from 'node:crypto';
import SEED from '../data/seed.json' with { type: 'json' };
import type { CockpitDatabase } from './types.d.ts';

function hash(password: string): string {
  // 固定演示盐值，保证种子可复现；口令仅用于本地演示
  const salt = 'cockpit-seed';
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}

export function seedDatabase(): CockpitDatabase {
  return {
    projects: [
      { id: 'p-cockpit', name: '驾驶舱', code: 'COCKPIT', owner: '产品组', status: '进行中', progress: 65, summary: '分层底座的主控台：项目、台账、交付物与系统管理。', repo: 'projects/cockpit' },
      { id: 'p-storefront', name: '商城前台', code: 'STOREFRONT', owner: '前台组', status: '进行中', progress: 40, summary: '商品目录与订单列表，验证多项目同壳切换。', repo: 'projects/storefront' },
      { id: 'p-admin', name: 'Scaffold 管理后台', code: 'SCAFFOLD', owner: '后台组', status: '进行中', progress: 70, summary: 'scaffold-master 全量内化演示：CRUD、日志、代码生成与可视化。', repo: 'projects/admin-scaffold' },
    ],
    categories: [
      { id: 'c-rnd', name: '研发', tone: 'info', order: 10 },
      { id: 'c-design', name: '设计', tone: 'neutral', order: 20 },
      { id: 'c-ops', name: '运营', tone: 'warning', order: 30 },
      { id: 'c-buy', name: '采购', tone: 'success', order: 40 },
    ],
    ledger: [
      { id: 'l-1', date: '2026-12-01', projectId: 'p-cockpit', categoryId: 'c-rnd', direction: '收入', amount: 12000, title: '底座首期内核交付', note: '合同一期' },
      { id: 'l-2', date: '2026-12-03', projectId: 'p-cockpit', categoryId: 'c-design', direction: '支出', amount: 3200, title: '设计令牌整理', note: '按页结算' },
      { id: 'l-3', date: '2026-12-08', projectId: 'p-storefront', categoryId: 'c-ops', direction: '收入', amount: 5600, title: '商城试用环境开通', note: '' },
      { id: 'l-4', date: '2026-12-10', projectId: 'p-storefront', categoryId: 'c-rnd', direction: '支出', amount: 1500, title: '商城接口适配', note: '数据源适配器' },
      { id: 'l-5', date: '2026-12-15', projectId: 'p-admin', categoryId: 'c-buy', direction: '支出', amount: 890, title: '脚手架授权采购', note: '' },
    ],
    artifacts: [
      { id: 'a-1', name: '统一装配运行时', projectId: 'p-cockpit', version: 'v0.1.0', kind: '交付包', status: '已发布', path: 'output/cockpit', note: 'node server.ts 一条命令运行' },
      { id: 'a-2', name: '设计资产快照', projectId: 'p-cockpit', version: 'v0.1.0', kind: '设计', status: '已完成', path: 'archive/legacy-platform/design-system/A10_design_system', note: '令牌/主题/图标/外观套' },
      { id: 'a-3', name: '商城前台页面', projectId: 'p-storefront', version: 'v0.1.0', kind: '页面', status: '草稿', path: 'projects/storefront', note: '商品目录 + 订单列表' },
      { id: 'a-4', name: '后台能力清单', projectId: 'p-admin', version: 'v0.1.0', kind: '项目', status: '已完成', path: 'projects/admin-scaffold', note: '标准项目结构（独立界面）' },
    ],
    services: [
      { id: 's-file', name: '本地文件存储（项目内）', kind: '数据', status: '正常', note: '原子写 JSON，不进 Git' },
      { id: 's-auth', name: '认证与会话', kind: '认证', status: '正常', note: 'sha256+salt 口令哈希 + HttpOnly 会话 Cookie' },
      { id: 's-policy', name: '权限策略内核', kind: '权限', status: '正常', note: '角色 → 分区动作策略，带通配与默认拒绝' },
      { id: 's-runtime', name: '项目独立运行时', kind: '运行时', status: '正常', note: '自带 node:http 与静态服务，不依赖统一装配' },
      { id: 's-design', name: '设计令牌与外观', kind: '呈现', status: '正常', note: '拷入 assets/design-tokens 与出处凭证' },
    ],
    'design-assets': SEED['design-assets'],
    help: SEED.help,
    settings: [
      { id: 'site', siteName: '开物 · 驾驶舱', brand: 'cockpit', locale: 'zh-CN', announcement: '欢迎使用开物驾驶舱（独立迁移版）', maintenance: false },
    ],
    roles: [
      { id: 'admin', name: '管理员', permissions: ['*'] },
      { id: 'operator', name: '运营', permissions: ['business:view', 'business:write'] },
      { id: 'viewer', name: '只读访客', permissions: ['business:view'] },
    ],
    accounts: [
      { id: 'u-admin', username: 'admin', name: '管理员', role: 'admin', active: true, passwordHash: hash('admin123') },
      { id: 'u-operator', username: 'operator', name: '运营员', role: 'operator', active: true, passwordHash: hash('operator123') },
      { id: 'u-viewer', username: 'viewer', name: '只读访客', role: 'viewer', active: true, passwordHash: hash('viewer123') },
    ],
    audit: [],
  };
}
