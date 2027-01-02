/**
 * region-1 各档的演示信息架构（内容声明，不含样式与尺寸）。
 * 契约见 ../layout-fixtures.ts 的 LayoutFixture；没有声明的档落回 DEFAULT_FIXTURE。
 */

import type { LayoutFixture } from '../layout-fixtures.ts';

export const fixtures: Readonly<Record<string, LayoutFixture>> = {
  // 只有 region-1 用到这个键：单列文档型外壳，没有侧栏与顶栏，导航只有一份分组，不假装有多级结构。
  // 用 `族:档` 是因为 `standard` 这个名字在 region-5/6 另有所指（驾驶舱标准档），两者不是同一个产品。
  'region-1:standard': {
    product: '开物 · 平台治理',
    account: '产品负责人',
    sections: [
      {
        id: 'governance',
        label: '治理',
        items: [
          { id: 'assets', label: '资产清单', icon: 'package', active: true, children: [
            { id: 'assets.shells', label: '外壳与布局', icon: 'layout-grid' },
            { id: 'assets.contracts', label: '契约', icon: 'file-text' },
            { id: 'assets.tokens', label: '令牌', icon: 'layers' },
          ] },
          { id: 'checks', label: '门禁', icon: 'circle-help' },
          { id: 'releases', label: '发版记录', icon: 'chart-column' },
        ],
      },
    ],
    tabs: [
      { id: 'assets', title: '资产清单', icon: 'package', active: true },
      { id: 'checks', title: '门禁', icon: 'circle-help' },
      { id: 'releases', title: '发版记录', icon: 'chart-column' },
    ],
    title: '资产清单',
    rows: [
      { name: '外壳族 region-2 / 9 套布局', state: '已验收', updated: '今天 11:20' },
      { name: '外壳族 region-5 / 4 套布局', state: '待验收', updated: '今天 10:05' },
      { name: '契约 kaiwu.shell-layout/3', state: '已冻结', updated: '昨天 21:12' },
      { name: '令牌集 appearance', state: '已冻结', updated: '昨天 19:33' },
    ],
    status: [
      { label: '只读视图', detail: '未进入编辑态', icon: 'file-text' },
      { label: '87 组合', detail: '29 套 × 3 端', icon: 'layout-grid' },
    ],
  },
};
