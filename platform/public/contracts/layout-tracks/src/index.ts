/**
 * 排布轨道契约（kaiwu.layout-tracks/1）：
 * 把「一个区占多宽/多高」从裸像素字符串升级成可表达、可求解、可校验的尺寸策略。
 *
 * 五种轨道策略与 CSS Grid 的标准轨宽函数一一对应，不自造词汇：
 *
 * | 策略      | 语义                     | CSS 输出                        |
 * | --------- | ------------------------ | ------------------------------- |
 * | `fixed`   | 固定像素                 | `232px`                         |
 * | `flex`    | 按权重分剩余空间         | `1fr` / `minmax(480px, 1fr)`    |
 * | `auto`    | 由内容决定（可带下限）   | `auto` / `minmax(320px, auto)`  |
 * | `bounded` | 在上下限之间             | `minmax(200px, 280px)`          |
 * | `capped`  | 由内容决定但不超过上限   | `fit-content(320px)`            |
 *
 * 同一份声明既给出 CSS（浏览器按标准算），也给出像素解（平台自己算），
 * 两者出自同一张表：资产中心要拿像素解判断「这个宽度下还放不放得下」，
 * 断点降级要拿像素解决定折叠到哪一档，而不是让每个消费方各写一套 if。
 *
 * 不依赖 Node、DOM 或任何具体资产。
 */

/** 轨道策略封闭枚举：实现可多套，维度不可被实例扩充。 */
export const LAYOUT_TRACK_KINDS = ['fixed', 'flex', 'auto', 'bounded', 'capped'] as const;
export type LayoutTrackKind = (typeof LAYOUT_TRACK_KINDS)[number];

export type LayoutTrack =
  | { readonly kind: 'fixed'; readonly px: number }
  | { readonly kind: 'flex'; readonly weight: number; readonly min?: number }
  | { readonly kind: 'auto'; readonly min?: number }
  | { readonly kind: 'bounded'; readonly min: number; readonly max: number }
  | { readonly kind: 'capped'; readonly max: number };

/**
 * 区宽档：与页面布局契约同一套词汇（窄 / 中 / 宽 / 流式），
 * 页面只声明「够不够放」，像素阈值只有这里一份。
 */
export const LAYOUT_WIDTH_STEPS = ['narrow', 'medium', 'wide', 'fluid'] as const;
export type LayoutWidthStep = (typeof LAYOUT_WIDTH_STEPS)[number];

/** 宽档对应的最小可用像素；fluid 不设下限（由宿主给多少算多少）。 */
export const LAYOUT_WIDTH_STEP_PX: Readonly<Record<LayoutWidthStep, number>> = Object.freeze({
  narrow: 240,
  medium: 320,
  wide: 480,
  fluid: 0,
});

/** 断点封闭枚举，与外壳契约同一套名字。 */
export const LAYOUT_BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;
export type LayoutBreakpoint = (typeof LAYOUT_BREAKPOINTS)[number];

/**
 * 断点下界（视口宽，px）。取主流设计系统的交集区间而非自造：
 * 768 是 Bootstrap / Material / Carbon 共有的平板起点，1120 让 232+56+内容 五区完整形态
 * 不再挤压内容区（Carbon 的 1056 与常见后台 1200 之间取中）。
 */
export const LAYOUT_BREAKPOINT_MIN_WIDTH: Readonly<Record<LayoutBreakpoint, number>> = Object.freeze({
  desktop: 1120,
  tablet: 768,
  mobile: 0,
});

/**
 * 断点基准视口：静态求解「flex 轨道有多宽」时的代表尺寸。
 *
 * 轨道里只有 `fixed` 与视口无关；`flex` / `auto` 的宽度必须落在某个视口上才算得出来。
 * 取行业默认设计画布而非自造：1440×900 是桌面后台的默认稿（也是回归截图的基准），
 * 1024×768 是 iPad 横屏，390×844 是 iPhone 15 逻辑分辨率。
 *
 * 用途只有一个：装配期按断点预算出每个区的像素尺寸，让槽位形态在服务端就定下来。
 * 它不参与运行时布局——真实视口由浏览器按同一份轨道算法自行排布。
 */
export const LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT: Readonly<Record<LayoutBreakpoint, { readonly width: number; readonly height: number }>> = Object.freeze({
  desktop: Object.freeze({ width: 1440, height: 900 }),
  tablet: Object.freeze({ width: 1024, height: 768 }),
  mobile: Object.freeze({ width: 390, height: 844 }),
});

/** 轨道间距；kaiwu 外壳按 flush 布局，默认无间隙，允许需要时给。 */
export const LAYOUT_GAP_PX = 0;

export interface LayoutTrackValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function positiveNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function nonNegativeNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

/** 单条轨道自检：说清哪条、错在哪，不做静默兜底。 */
function trackErrors(track: unknown, at: string): readonly string[] {
  if (!isRecord(track)) return [`${at} 必须是对象`];
  const kind = track.kind;
  if (typeof kind !== 'string' || !(LAYOUT_TRACK_KINDS as readonly string[]).includes(kind)) {
    return [`${at}.kind「${String(kind)}」不在 ${LAYOUT_TRACK_KINDS.join(' / ')} 之内`];
  }
  const errors: string[] = [];
  switch (kind as LayoutTrackKind) {
    case 'fixed':
      if (!nonNegativeNumber(track.px)) errors.push(`${at}.px 必须是非负数字`);
      break;
    case 'flex':
      if (!positiveNumber(track.weight)) errors.push(`${at}.weight 必须是正数`);
      if (track.min !== undefined && !nonNegativeNumber(track.min)) errors.push(`${at}.min 必须是非负数字`);
      break;
    case 'auto':
      if (track.min !== undefined && !nonNegativeNumber(track.min)) errors.push(`${at}.min 必须是非负数字`);
      break;
    case 'bounded':
      if (!nonNegativeNumber(track.min)) errors.push(`${at}.min 必须是非负数字`);
      if (!nonNegativeNumber(track.max)) errors.push(`${at}.max 必须是非负数字`);
      if (nonNegativeNumber(track.min) && nonNegativeNumber(track.max) && track.max < track.min) {
        errors.push(`${at}.max 不得小于 min`);
      }
      break;
    case 'capped':
      if (!positiveNumber(track.max)) errors.push(`${at}.max 必须是正数`);
      break;
  }
  return errors;
}

/** 一组轨道自检；`field` 是出错时的定位前缀（如 `grid.columns`）。 */
export function validateLayoutTracks(value: unknown, field = 'tracks'): LayoutTrackValidation {
  const errors: string[] = [];
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, errors: [`${field} 必须是非空数组`] };
  }
  value.forEach((track, index) => errors.push(...trackErrors(track, `${field}[${index}]`)));
  return { ok: errors.length === 0, errors };
}

/** 单条轨道 → CSS 轨宽函数（与浏览器的标准实现对齐，不拼自定义表达式）。 */
export function layoutTrackCss(track: LayoutTrack): string {
  switch (track.kind) {
    case 'fixed':
      return `${track.px}px`;
    case 'flex':
      return track.min === undefined ? `${track.weight}fr` : `minmax(${track.min}px, ${track.weight}fr)`;
    case 'auto':
      return track.min === undefined ? 'auto' : `minmax(${track.min}px, auto)`;
    case 'bounded':
      return `minmax(${track.min}px, ${track.max}px)`;
    case 'capped':
      return `fit-content(${track.max}px)`;
  }
}

/** 一组轨道 → 可内联的 `grid-template-*` 值。 */
export function layoutTracksCss(tracks: readonly LayoutTrack[]): string {
  return tracks.map(layoutTrackCss).join(' ');
}

/** 该轨道是否有弹性（能吃掉剩余空间）。 */
export function layoutTrackIsFlexible(track: LayoutTrack): boolean {
  return track.kind === 'flex';
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function baseOf(track: LayoutTrack, content: number): number {
  switch (track.kind) {
    case 'fixed':
      return track.px;
    case 'flex':
      return track.min ?? 0;
    case 'auto':
      return Math.max(content, track.min ?? 0);
    case 'bounded':
      return track.min;
    case 'capped':
      return Math.min(content, track.max);
  }
}

function floorOf(track: LayoutTrack): number {
  switch (track.kind) {
    case 'fixed':
      return track.px;
    case 'flex':
      return track.min ?? 0;
    case 'auto':
      return track.min ?? 0;
    case 'bounded':
      return track.min;
    case 'capped':
      return 0;
  }
}

function canShrink(track: LayoutTrack): boolean {
  return track.kind !== 'fixed';
}

/**
 * 轨道求解：给定可用长度，算出每条轨道的实际像素（等价于 CSS Grid 的轨宽算法，
 * 只保留外壳排布会用到的那部分——固定、弹性、内容自适应、上下界）。
 *
 * - 内容尺寸由调用方按需给（`contentSizes[i]`），不给时 `auto`/`capped` 视为 0 / 上限。
 * - 剩余空间优先给 `flex`，按权重分，单轨不低于自身下限；分不干净的余量再滚一轮（最多 4 轮）。
 * - 空间不足时只收缩可缩轨（`auto` / `bounded` / `flex`），缩到各自下限为止，`fixed` 不动。
 */
/**
 * 一组轨道「刚好放下」时的最小占用（不含间距）：各轨道基础尺寸之和。
 *
 * 和 `resolveLayoutTracks` 共用同一份 `baseOf`，所以「某个布局最少需要多宽」只有这一个口径——
 * 断点判定不该另写一套加法。
 */
export function minTracksSize(tracks: readonly LayoutTrack[], contentSizes: readonly number[] = []): number {
  return tracks.reduce((sum, track, index) => sum + baseOf(track, contentSizes[index] ?? 0), 0);
}

export function resolveLayoutTracks(
  tracks: readonly LayoutTrack[],
  available: number,
  contentSizes: readonly number[] = [],
): readonly number[] {
  if (tracks.length === 0) return [];
  const usable = Math.max(0, available);
  const sizes = tracks.map((track, index) => baseOf(track, contentSizes[index] ?? 0));
  let used = sizes.reduce((sum, size) => sum + size, 0);
  let free = usable - used;

  if (free > 0) {
    for (let pass = 0; pass < 4 && free > 0.05; pass += 1) {
      const flexible = tracks
        .map((track, index) => ({ track, index }))
        .filter((entry) => entry.track.kind === 'flex');
      if (flexible.length === 0) break;
      const totalWeight = flexible.reduce((sum, entry) => sum + (entry.track.kind === 'flex' ? entry.track.weight : 0), 0);
      if (totalWeight <= 0) break;
      let consumed = 0;
      for (const entry of flexible) {
        if (entry.track.kind !== 'flex') continue;
        const share = (free * entry.track.weight) / totalWeight;
        const next = round(sizes[entry.index]! + share);
        consumed += next - sizes[entry.index]!;
        sizes[entry.index] = next;
      }
      if (consumed <= 0.05) break;
      free -= consumed;
    }
  } else if (free < 0) {
    let deficit = -free;
    for (let pass = 0; pass < 4 && deficit > 0.05; pass += 1) {
      const shrinkable = tracks
        .map((track, index) => ({ track, index }))
        .filter((entry) => canShrink(entry.track) && sizes[entry.index]! - floorOf(entry.track) > 0.05);
      if (shrinkable.length === 0) break;
      const capacity = shrinkable.reduce((sum, entry) => sum + (sizes[entry.index]! - floorOf(entry.track)), 0);
      if (capacity <= 0.05) break;
      let taken = 0;
      for (const entry of shrinkable) {
        const room = sizes[entry.index]! - floorOf(entry.track);
        const share = Math.min(room, (deficit * room) / capacity);
        sizes[entry.index] = round(sizes[entry.index]! - share);
        taken += share;
      }
      if (taken <= 0.05) break;
      deficit -= taken;
    }
  }
  return sizes.map((size) => round(Math.max(0, size)));
}

export interface LayoutRegionRect {
  /** grid 区名（`areas` 里的 token）。 */
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** 跨几列 / 几行（1 表示只占一格）。 */
  readonly columnSpan: number;
  readonly rowSpan: number;
}

export interface LayoutGridSize {
  readonly width: number;
  readonly height: number;
  /** 列/行间距，缺省取 `LAYOUT_GAP_PX`。 */
  readonly gap?: number;
}

function matrixOf(areas: readonly string[]): readonly (readonly string[])[] {
  return areas.map((row) => row.trim().split(/\s+/).filter((token) => token.length > 0));
}

/**
 * 区域几何求解：由 grid-template-areas 矩阵 + 轨道尺寸，算出每个区在画布里的 rect。
 *
 * 一个区可以跨列跨行（同一 token 在相邻格重复出现），矩形按最小/最大行列取包络——
 * 这与 CSS 的 grid-area 语义一致，所以「侧区通高」这类形态不需要另写几何。
 */
export function resolveLayoutRegions(
  areas: readonly string[],
  columns: readonly LayoutTrack[],
  rows: readonly LayoutTrack[],
  size: LayoutGridSize,
  contentSizes: { readonly columns?: readonly number[]; readonly rows?: readonly number[] } = {},
): readonly LayoutRegionRect[] {
  const matrix = matrixOf(areas);
  const gap = size.gap ?? LAYOUT_GAP_PX;
  // 间距先扣：轨道分配的是扣掉间隙之后的净空间，否则总宽会超出容器。
  const columnSizes = resolveLayoutTracks(
    columns,
    size.width - gap * Math.max(0, columns.length - 1),
    contentSizes.columns,
  );
  const rowSizes = resolveLayoutTracks(
    rows,
    size.height - gap * Math.max(0, rows.length - 1),
    contentSizes.rows,
  );
  const offsets = (sizes: readonly number[]): readonly number[] => {
    const result: number[] = [];
    let cursor = 0;
    for (const track of sizes) {
      result.push(cursor);
      cursor += track + gap;
    }
    return result;
  };
  const columnOffsets = offsets(columnSizes);
  const rowOffsets = offsets(rowSizes);
  const boxes = new Map<string, { minColumn: number; maxColumn: number; minRow: number; maxRow: number }>();
  matrix.forEach((row, rowIndex) => {
    row.forEach((token, columnIndex) => {
      if (token === '.') return;
      const current = boxes.get(token);
      if (current === undefined) {
        boxes.set(token, { minColumn: columnIndex, maxColumn: columnIndex, minRow: rowIndex, maxRow: rowIndex });
        return;
      }
      boxes.set(token, {
        minColumn: Math.min(current.minColumn, columnIndex),
        maxColumn: Math.max(current.maxColumn, columnIndex),
        minRow: Math.min(current.minRow, rowIndex),
        maxRow: Math.max(current.maxRow, rowIndex),
      });
    });
  });
  return [...boxes.entries()].map(([id, box]): LayoutRegionRect => {
    const x = columnOffsets[box.minColumn] ?? 0;
    const y = rowOffsets[box.minRow] ?? 0;
    const width = columnSizes.slice(box.minColumn, box.maxColumn + 1).reduce((sum, value) => sum + value, 0)
      + gap * (box.maxColumn - box.minColumn);
    const height = rowSizes.slice(box.minRow, box.maxRow + 1).reduce((sum, value) => sum + value, 0)
      + gap * (box.maxRow - box.minRow);
    return {
      id,
      x: round(x),
      y: round(y),
      width: round(width),
      height: round(height),
      columnSpan: box.maxColumn - box.minColumn + 1,
      rowSpan: box.maxRow - box.minRow + 1,
    };
  });
}

/** 按视口宽判断落在哪个断点。 */
export function layoutBreakpointOf(viewportWidth: number): LayoutBreakpoint {
  if (viewportWidth >= LAYOUT_BREAKPOINT_MIN_WIDTH.desktop) return 'desktop';
  if (viewportWidth >= LAYOUT_BREAKPOINT_MIN_WIDTH.tablet) return 'tablet';
  return 'mobile';
}

/** 区宽档 → 最小像素（`fluid` 返回 0，表示不设下限）。 */
export function layoutWidthStepPx(step: LayoutWidthStep): number {
  return LAYOUT_WIDTH_STEP_PX[step];
}
