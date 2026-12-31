/**
 * 「布局」维度的数据投影：行 = 内容区分区，列 = 外壳。
 *
 * 全部来自真文件，任何一格都不手写：
 * - 分区声明与列轨道：`contracts/page-layout`（经 `layoutTracks` 投影，不二次计算比例）
 * - 外壳能否承载：`layouts/<shell>/appearance/layout-answer.json` 的逐条答复
 * - 承载词命中情况：`checkShellCarriesLayouts` 的逐分区缺失清单
 */
import {
  PAGE_LAYOUT_IDS,
  layoutTracks,
  pageLayoutById,
  type PageLayoutId,
  type PageLayoutRequirement,
} from '../public/contracts/page-layout/src/index.ts';
import { DEFAULT_FRONTEND_DIR } from './icons.ts';
import { checkShellCarriesLayouts } from './shell.ts';

/** 分区在界面上的说法：行业通用名，不自创。 */
export const LAYOUT_LABELS: Readonly<Record<PageLayoutId, string>> = {
  single: '单栏',
  'split-detail': '主从',
  'two-column': '双栏',
};

/** 插入点接受什么，直接说人话：内容 / 动作 / 从区内容 / 提示。 */
export const INSERTION_KIND_LABELS: Readonly<Record<string, string>> = {
  content: '内容',
  actions: '动作',
  detail: '从区内容',
  notice: '提示',
};

/** 承载词的人话，用于把缺失项直接显示出来，而不是丢一个机器标识给用户。 */
export const CARRIAGE_LABELS: Readonly<Record<PageLayoutRequirement, string>> = {
  'second-column': '第二栏',
  'independent-scrolling': '逐区独立滚动',
  'floating-layer': '浮层承载',
};

export interface LayoutInsertionPointRow {
  readonly id: string;
  /** 插入点所在的区（布局自己的区名）。 */
  readonly region: string;
  /** 接受的内容形态，已翻成人话。 */
  readonly accepts: readonly string[];
  /** 该插入点所在的区在哪些断点会退出排布；空数组表示一直都在。 */
  readonly hiddenOn: readonly string[];
}

export interface LayoutCarriageCell {
  readonly shellId: string;
  /** 外壳答复里是否答了这套分区（契约层事实）。 */
  readonly answered: boolean;
  /** 该外壳的渲染绑定是否已接线消费轨道（实现层事实，由调用方传入）。 */
  readonly ready: boolean;
  /** 三态：可装 / 契约答了但绑定未接 / 装不了。界面据此显示不同语义，不能混成一个对勾。 */
  readonly state: 'ready' | 'contract-only' | 'blocked';
  /** 缺的承载项，已翻成人话；空数组表示该外壳能装这套分区。 */
  readonly missing: readonly string[];
  /** 外壳答复是否可读（文件缺失或校验失败时为 false，与"不支持"分开显示）。 */
  readonly answerReadable: boolean;
}

export interface LayoutDimensionRow {
  readonly layoutId: PageLayoutId;
  readonly label: string;
  /** 桌面端列轨道，直接取自 `layoutTracks`。 */
  readonly columns: string;
  /** 断点下退出的区，形如 `tablet: detail / mobile: detail`。 */
  readonly retreat: string;
  /** 该分区声明的区，按声明顺序。 */
  readonly regions: readonly string[];
  /** 页面能往哪里插东西：插入点、所在区、接受的内容形态；窄屏退出时一并标出来。 */
  readonly insertionPoints: readonly LayoutInsertionPointRow[];
  readonly cells: readonly LayoutCarriageCell[];
}

function retreatOf(layoutId: PageLayoutId): string {
  const layout = pageLayoutById(layoutId);
  const parts: string[] = [];
  for (const breakpoint of ['tablet', 'mobile'] as const) {
    const hidden = layoutTracks(layout, breakpoint).hidden;
    if (hidden.length > 0) parts.push(`${breakpoint}: ${hidden.join(' / ')}`);
  }
  return parts.join('，');
}

/** 页面可直接消费的成品：外壳清单与行同源产生，视图不再自己推外壳。 */
export interface LayoutCarriage {
  readonly shellIds: readonly string[];
  readonly rows: readonly LayoutDimensionRow[];
}

/**
 * 由外壳的真实绑定声明组装成品：外壳清单与「绑定是否已接线」都从绑定表读，
 * 不维护第二份手写清单。
 */
export function buildLayoutCarriage(
  shells: readonly { readonly shellId: string; readonly ready: boolean }[],
  frontendDir: string = DEFAULT_FRONTEND_DIR,
): LayoutCarriage {
  const shellIds = shells.map((shell) => shell.shellId);
  const readyByShell: Record<string, boolean> = {};
  for (const shell of shells) readyByShell[shell.shellId] = shell.ready;
  return { shellIds, rows: layoutCarriageMatrix(shellIds, frontendDir, readyByShell) };
}

/**
 * 承载矩阵。外壳列表显式传入，不猜：调用方决定要展示哪些外壳。
 */
export function layoutCarriageMatrix(
  shellIds: readonly string[],
  frontendDir: string = DEFAULT_FRONTEND_DIR,
  readyByShell: Readonly<Record<string, boolean>> = {},
): readonly LayoutDimensionRow[] {
  const carriages = shellIds.map((shellId) => ({ shellId, carriage: checkShellCarriesLayouts(shellId, frontendDir) }));
  return PAGE_LAYOUT_IDS.map((layoutId) => {
    const layout = pageLayoutById(layoutId);
    const desktop = layoutTracks(layout);
    return {
      layoutId,
      label: LAYOUT_LABELS[layoutId],
      columns: desktop.columns,
      retreat: retreatOf(layoutId),
      regions: layout.regions.map((region) => region.id),
      insertionPoints: layout.insertionPoints.map((point) => ({
        id: point.id,
        region: point.region,
        accepts: point.accepts.map((kind) => INSERTION_KIND_LABELS[kind] ?? kind),
        hiddenOn: layout.responsive
          .filter((adjustment) => (adjustment.hiddenRegions ?? []).includes(point.region))
          .map((adjustment) => adjustment.breakpoint),
      })),
      cells: carriages.map(({ shellId, carriage }) => {
        const missing = carriage.missing[layoutId];
        // 答复答了不等于能看：还要看这个外壳的绑定是否真的会按轨道切格。
        const answered = carriage.ok && missing === undefined;
        const ready = readyByShell[shellId] === true;
        return {
          shellId,
          answered,
          ready,
          state: answered ? (ready ? 'ready' : 'contract-only') : 'blocked',
          missing: (missing ?? []).map((requirement) => CARRIAGE_LABELS[requirement]),
          answerReadable: carriage.errors.length === 0,
        };
      }),
    };
  });
}
