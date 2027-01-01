/**
 * 13 种外壳级布局的声明表（`kaiwu.shell.partition-layout/1`）。
 *
 * 一条声明只说两件事：有哪几个区、每个区占 grid 的哪块格子。
 * 槽位落区与呈现形态不在这里重复写——由 `binding-rules.ts` 按区域集合推导，
 * 所以新增一种布局只要补 regions 与 grid，12 条槽位绑定不会漏写也不会互相矛盾。
 *
 * 布局口径：主区唯一，副区按方位与层数挂载；页内右检查器、页内底部面板、
 * 右侧浮层、手机抽屉都不计入常驻副区（前者属页面布局，后者属断点形态）。
 */

import type { ShellRegionRole } from '../../../../../public/contracts/shell-slots/src/index.ts';

/** grid 分区：与 CSS `grid-template-*` 同形，areas 每行的 token 数必须等于 columns 数。 */
export interface PartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly string[];
  readonly rows: readonly string[];
}

export interface PartitionRegionSpec {
  readonly id: string;
  readonly label: string;
  /** 区域角色，取自外壳契约的封闭枚举；同一角色可出现多次（三层上带、双列侧栏）。 */
  readonly role: ShellRegionRole;
  readonly description: string;
}

export interface PartitionLayout {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly regions: readonly PartitionRegionSpec[];
  readonly grid: PartitionGrid;
  /** 平板档分区；缺省时按窄屏规则推导。 */
  readonly tablet?: PartitionGrid;
  readonly mobile?: PartitionGrid;
  /** 窄屏从 grid 移除、改由抽屉承载的区域。 */
  readonly drawerRegions?: readonly string[];
}

const REGION = {
  side: (id = 'side', label = '侧区'): PartitionRegionSpec => ({
    id, label, role: 'side', description: '通高侧区，垂直方向承载导航与分区树',
  }),
  rail: (): PartitionRegionSpec => ({
    id: 'rail', label: '图标条', role: 'side', description: '窄图标条，只放一级分区的图标入口',
  }),
  panel: (id = 'panel', label = '二级面板'): PartitionRegionSpec => ({
    id, label, role: 'side', description: '图标条旁的二级面板，展示当前分区的导航',
  }),
  header: (id = 'header', label = '顶栏带'): PartitionRegionSpec => ({
    id, label, role: 'header', description: '横向顶带，承载品牌、账号、动作与全局入口',
  }),
  tabs: (): PartitionRegionSpec => ({
    id: 'tabs', label: '页签带', role: 'tabs', description: '横向页签带，承载多视图并行',
  }),
  content: (): PartitionRegionSpec => ({
    id: 'content', label: '主内容区', role: 'content', description: '主内容区，业务页面唯一落点',
  }),
  footer: (id = 'footer', label = '底栏带'): PartitionRegionSpec => ({
    id, label, role: 'footer', description: '横向底带，承载状态、进度或移动端主导航',
  }),
} as const;

const FULL = ['1fr'] as const;
const FULL_ROW = ['1fr'] as const;

/**
 * 13 种布局，编号即资产 id。id 里的 `-full-` 表示该带横跨全宽（左上角归带不归侧区）。
 */
export const PARTITION_LAYOUTS: readonly PartitionLayout[] = Object.freeze([
  {
    id: 'full-canvas',
    title: '全画布',
    summary: '只有主内容区，无任何常驻副区。',
    regions: [REGION.content()],
    grid: { areas: ['content'], columns: FULL, rows: FULL_ROW },
  },
  {
    id: 'header-content',
    title: '顶栏 + 内容',
    summary: '一条通宽顶带压在主内容区之上，左上角归顶带。',
    regions: [REGION.header(), REGION.content()],
    grid: { areas: ['header', 'content'], columns: FULL, rows: ['48px', '1fr'] },
  },
  {
    id: 'sidebar-content',
    title: '侧栏 + 内容',
    summary: '左侧通高侧区，右侧主内容区，无顶带。',
    regions: [REGION.side(), REGION.content()],
    grid: { areas: ['side content'], columns: ['232px', '1fr'], rows: FULL_ROW },
    drawerRegions: ['side'],
  },
  {
    id: 'rail-content',
    title: '图标条 + 内容',
    summary: '窄图标条代替完整侧栏，只放一级分区图标。',
    regions: [REGION.rail(), REGION.content()],
    grid: { areas: ['rail content'], columns: ['64px', '1fr'], rows: FULL_ROW },
    drawerRegions: ['rail'],
  },
  {
    id: 'rail-panel-content',
    title: '图标条 + 二级面板 + 内容',
    summary: '双列侧区：图标条放一级分区，面板放当前分区的导航。',
    regions: [REGION.rail(), REGION.panel(), REGION.content()],
    grid: { areas: ['rail panel content'], columns: ['64px', '240px', '1fr'], rows: FULL_ROW },
    drawerRegions: ['rail', 'panel'],
  },
  {
    id: 'header-sidebar-content',
    title: '顶栏 + 侧栏 + 内容（侧栏通高）',
    summary: '侧区通高占左上角，顶带只横在右侧内容列之上。',
    regions: [REGION.side(), REGION.header(), REGION.content()],
    grid: {
      areas: ['side header', 'side content'],
      columns: ['232px', '1fr'],
      rows: ['48px', '1fr'],
    },
    drawerRegions: ['side'],
  },
  {
    id: 'header-full-sidebar-content',
    title: '顶栏通宽 + 侧栏 + 内容',
    summary: '顶带横跨全宽占左上角，侧区从顶带之下开始。',
    regions: [REGION.header(), REGION.side(), REGION.content()],
    grid: {
      areas: ['header header', 'side content'],
      columns: ['232px', '1fr'],
      rows: ['48px', '1fr'],
    },
    drawerRegions: ['side'],
  },
  {
    id: 'header-sidebar-content-footer',
    title: '顶栏 + 侧栏 + 内容 + 底栏',
    summary: '在侧栏通高的基础上补一条底带，底带只横在内容列下。',
    regions: [REGION.side(), REGION.header(), REGION.content(), REGION.footer()],
    grid: {
      areas: ['side header', 'side content', 'side footer'],
      columns: ['232px', '1fr'],
      rows: ['48px', '1fr', '28px'],
    },
    drawerRegions: ['side'],
  },
  {
    id: 'header-tabs-content',
    title: '顶栏 + 页签 + 内容',
    summary: '无侧区；顶带下加一条页签带，导航横排在顶带里。',
    regions: [REGION.header(), REGION.tabs(), REGION.content()],
    grid: { areas: ['header', 'tabs', 'content'], columns: FULL, rows: ['48px', '36px', '1fr'] },
  },
  {
    id: 'header-tabs-sidebar-content-footer',
    title: '顶栏 + 页签 + 侧栏 + 内容 + 底栏',
    summary: '五区完整形态：侧区通高，右侧自上而下顶带、页签带、内容、底带。',
    regions: [REGION.side(), REGION.header(), REGION.tabs(), REGION.content(), REGION.footer()],
    grid: {
      areas: ['side header', 'side tabs', 'side content', 'side footer'],
      columns: ['232px', '1fr'],
      rows: ['48px', '36px', '1fr', '28px'],
    },
    drawerRegions: ['side'],
  },
  {
    id: 'header-content-bottomnav',
    title: '顶栏 + 内容 + 底部导航',
    summary: '主导航落到通宽底带，只放 3–5 个图标入口，窄屏与桌面同一形态。',
    regions: [REGION.header(), REGION.content(), REGION.footer('footer', '底部导航')],
    grid: { areas: ['header', 'content', 'footer'], columns: FULL, rows: ['48px', '1fr', '56px'] },
  },
  {
    id: 'sidebar-content-panel-footer',
    title: '侧栏 + 内容 + 底部面板 + 状态栏',
    summary: '内容区下方挂一条可收面板（终端、详情），最底下是通宽状态栏。',
    regions: [REGION.side(), REGION.content(), REGION.footer('panel', '底部面板'), REGION.footer()],
    grid: {
      areas: ['side content', 'side panel', 'footer footer'],
      columns: ['232px', '1fr'],
      rows: ['1fr', '240px', '28px'],
    },
    drawerRegions: ['side'],
  },
  {
    id: 'header3-sidebar-content-footer',
    title: '三层上带 + 侧栏 + 内容 + 底栏',
    summary: '桌面工具形态：菜单栏、选项栏、页签带三层上带，侧区从第三层之下起。',
    regions: [
      REGION.header('menu', '菜单栏'),
      REGION.header('toolbar', '选项栏'),
      REGION.tabs(),
      REGION.side(),
      REGION.content(),
      REGION.footer(),
    ],
    grid: {
      areas: ['menu menu', 'toolbar toolbar', 'tabs tabs', 'side content', 'side footer'],
      columns: ['232px', '1fr'],
      rows: ['32px', '44px', '36px', '1fr', '28px'],
    },
    // 手机上三层上带压成两层：菜单栏与选项栏合并进一条，页签带与底栏照旧。
    mobile: { areas: ['menu', 'tabs', 'content', 'footer'], columns: FULL, rows: ['40px', '36px', '1fr', '28px'] },
    drawerRegions: ['side'],
  },
]);

/** 按 id 取布局声明；未知 id 返回 undefined，由调用方决定报错还是回退。 */
export function partitionLayoutById(id: string): PartitionLayout | undefined {
  return PARTITION_LAYOUTS.find((item) => item.id === id);
}
