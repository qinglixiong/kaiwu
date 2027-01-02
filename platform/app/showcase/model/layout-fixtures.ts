/**
 * 每档布局的演示信息架构。
 *
 * 为什么要有这一层：29 档布局如果共用一套「概览 / 项目 / 资产」的演示内容，那么「换档」看到的
 * 只是同样几行字换个排法——几何变了、信息架构没变，判断不了这套布局是不是真能装一个产品。
 * 所以每一档给一份和它对标产品相符的信息架构：VS Code 是文件树 + 编辑器，Jira 是项目 + 看板，
 * GitHub 是仓库 + 代码，Ant Pro 是后台模块 + 表格。
 *
 * 这里只放内容（名词与层级），不放样式、不放尺寸：外观档管长相，布局档管几何，这一份只管「装什么」。
 *
 * 分片：六个外壳族各一份 `fixtures/region-N.ts`，各自只写自己族的档，避免并行施工互相覆盖。
 */

export interface LayoutFixtureNavItem {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly active?: boolean;
  readonly children?: readonly { readonly id: string; readonly label: string; readonly icon: string; readonly active?: boolean }[];
}

export interface LayoutFixtureSection {
  readonly id: string;
  readonly label: string;
  readonly items: readonly LayoutFixtureNavItem[];
}

export interface LayoutFixture {
  /** 项目/工作区切换器上显示的名字。 */
  readonly product: string;
  /** 账号名。 */
  readonly account: string;
  readonly sections: readonly LayoutFixtureSection[];
  readonly tabs: readonly { readonly id: string; readonly title: string; readonly icon: string; readonly active?: boolean }[];
  readonly title: string;
  readonly rows: readonly { readonly name: string; readonly state: string; readonly updated: string }[];
  readonly status: readonly { readonly label: string; readonly detail: string; readonly icon: string }[];
}

/** 缺省档：没有专门声明演示内容的布局用它，保证任何档都能渲出一份完整信息架构而不是空白。 */
export const DEFAULT_FIXTURE: LayoutFixture = {
  product: '开物 · 演示',
  account: '演示用户',
  sections: [
    {
      id: 'workspace',
      label: '工作区',
      items: [
        { id: 'overview', label: '概览', icon: 'home', active: true, children: [
          { id: 'overview.activity', label: '动态', icon: 'layers' },
          { id: 'overview.health', label: '健康度', icon: 'chart-column' },
          { id: 'overview.owners', label: '负责人', icon: 'users' },
        ] },
        { id: 'projects', label: '项目', icon: 'folder' },
        { id: 'assets', label: '资产', icon: 'package' },
        { id: 'documents', label: '文档', icon: 'file-text' },
        { id: 'reports', label: '报表', icon: 'chart-column' },
      ],
    },
  ],
  tabs: [
    { id: 'overview', title: '概览', icon: 'home', active: true },
    { id: 'projects', title: '项目', icon: 'folder' },
    { id: 'assets', title: '资产', icon: 'package' },
  ],
  title: '概览',
  rows: [
    { name: '产品迭代看板', state: '正常', updated: '今天 09:12' },
    { name: '客户交付门户', state: '正常', updated: '今天 08:46' },
    { name: '官网视觉改版', state: '进行中', updated: '昨天 18:20' },
    { name: '供应链价格台账', state: '正常', updated: '昨天 16:05' },
  ],
  status: [
    { label: '存储：本地', detail: '已保存到工作区', icon: 'save' },
    { label: '已同步', detail: '刚刚', icon: 'refresh-cw' },
  ],
};

import { fixtures as shared } from './fixtures/shared.ts';
import { fixtures as region1 } from './fixtures/region-1.ts';
import { fixtures as region2 } from './fixtures/region-2.ts';
import { fixtures as region3 } from './fixtures/region-3.ts';
import { fixtures as region4 } from './fixtures/region-4.ts';

/** 分片清单：合并在导入期完成，键重复当场报错——后展开的静默盖掉前面的，是最难查的那种「换个族内容就变了」。 */
const SHARDS: readonly (readonly [string, Readonly<Record<string, LayoutFixture>>])[] = [
  ['shared', shared],
  ['region-1', region1],
  ['region-2', region2],
  ['region-3', region3],
  ['region-4', region4],
];

const merged = new Map<string, LayoutFixture>();
for (const [shard, table] of SHARDS) {
  for (const [key, fixture] of Object.entries(table)) {
    const owner = merged.has(key) ? SHARDS.find(([, other]) => key in other)?.[0] : undefined;
    if (owner !== undefined) throw new Error(`演示内容键「${key}」在 ${owner} 与 ${shard} 里各声明了一份：一族一份或挪去 shared.ts`);
    merged.set(key, fixture);
  }
}

const FIXTURES: Readonly<Record<string, LayoutFixture>> = Object.fromEntries(merged);

/**
 * 按「外壳族 + 布局档」取演示内容。
 *
 * 查表顺序：`族:档` → 档 → 缺省。同一套布局在多个族里复用（ant-pro 在 region-2/3/4 都有）
 * 时共用一份内容；某个族的同一档确实需要不同语汇，就用 `族:档` 单独覆盖。
 */
export function fixtureFor(form: string, algorithm: string): LayoutFixture {
  return FIXTURES[`${form}:${algorithm}`] ?? FIXTURES[algorithm] ?? DEFAULT_FIXTURE;
}

/** 已声明演示内容的档数，供诊断页与测试核对覆盖率。 */
export function fixtureKeys(): readonly string[] {
  return Object.keys(FIXTURES).sort();
}
