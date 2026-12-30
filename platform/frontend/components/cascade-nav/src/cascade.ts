/**
 * 级联导航（任意多级）的纯状态模型。
 *
 * 状态纪律继承热铁盒 createWorkbench（功能 › 模块 › 界面），去掉写死的三级与业务假设：
 * - open 是唯一真相源（当前打开的工作），三级选中一律由它推导，绝不各记各的；
 * - browse 只是"浏览到哪儿"，决定下一级候选；上一级决定下一级候选，不作全局清单；
 * - browse / open 分离：action='browse' 只改浏览路径，不覆盖已打开的工作；
 *   action='open' 才推进 openedAt 与 open 路径，内容区只认 open 路径；
 * - 诚实高亮：浏览路径与打开路径在本级之前分叉时，本级不高亮为打开态。
 *
 * 本包不渲染 DOM、不依赖任何框架或具体组件；宿主把每行结果喂给自己的标准行容器
 * （平台里即 tabs 的 React 绑定，挂在 .kw-row 上），宿主差异留在 binding。
 */

export interface CascadeOption {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly badge?: string;
}

export interface CascadeLevelDef {
  readonly id: string;
  readonly ariaLabel: string;
  /** browse：仅决定下一级候选；open：同时成为当前打开的工作。 */
  readonly action: 'browse' | 'open';
  /** 由上一级浏览路径决定本级候选；第 0 级收到空数组。 */
  readonly options: (parentPath: readonly string[]) => readonly CascadeOption[];
}

export interface CascadeState {
  /** 每级浏览位置，决定下一级候选。 */
  readonly browse: readonly string[];
  /** 唯一真相源：当前打开的工作路径。 */
  readonly open: readonly string[];
  /** 最后一次执行 open 的级索引；-1 表示尚未打开任何工作。 */
  readonly openedAt: number;
}

export interface CascadeLevelView {
  readonly id: string;
  readonly ariaLabel: string;
  readonly action: 'browse' | 'open';
  readonly options: readonly CascadeOption[];
  readonly selected: string;
  /** 浏览路径在本级之前是否与打开路径一致；不一致时不高亮为打开态。 */
  readonly honest: boolean;
  /** 本级打开的那一项；只有 honest 且 openedAt >= i 时才有值。 */
  readonly opened: string;
}

export interface CascadeView {
  readonly levels: readonly CascadeLevelView[];
  readonly state: CascadeState;
  /** 当前打开的工作路径（截到 openedAt）；内容区只认这条路径。 */
  readonly openPath: readonly string[];
}

function optionIds(options: readonly CascadeOption[]): readonly string[] {
  return options.filter((option) => !option.disabled).map((option) => option.id);
}

/** 按声明逐级求首项得到浏览路径；传入 initialSelected 时仅接受各级真实存在的选项。 */
function firstPath(levels: readonly CascadeLevelDef[], initialSelected?: readonly string[]): string[] {
  const path: string[] = [];
  for (let i = 0; i < levels.length; i++) {
    const level = levels[i]!;
    const available = optionIds(level.options(path));
    const wanted = initialSelected?.[i];
    path.push(wanted !== undefined && available.includes(wanted) ? wanted : available[0] ?? '');
  }
  return path;
}

/** 建立初始状态：默认打开到最后一个 open 级；传入 initialSelected 时仅接受各级真实存在的选项。 */
export function initialCascadeState(
  levels: readonly CascadeLevelDef[],
  initialSelected?: readonly string[],
): CascadeState {
  const browse = firstPath(levels, initialSelected);
  const openedAt = levels.reduce((acc, level, index) => (level.action === 'open' ? index : acc), -1);
  return { browse, open: browse.slice(0, openedAt + 1), openedAt };
}

/** 选中第 levelIndex 级的一项：重算本级及更深层的候选，并按 action 决定是否推进打开路径。 */
export function selectCascade(
  state: CascadeState,
  levels: readonly CascadeLevelDef[],
  levelIndex: number,
  optionId: string,
): CascadeState {
  if (levelIndex < 0 || levelIndex >= levels.length) return state;
  const level = levels[levelIndex]!;
  const parentPath = state.browse.slice(0, levelIndex);
  if (!optionIds(level.options(parentPath)).includes(optionId)) return state;
  const browse = state.browse.slice(0, levelIndex);
  browse.push(optionId);
  for (let i = levelIndex + 1; i < levels.length; i++) {
    browse.push(optionIds(levels[i]!.options(browse))[0] ?? '');
  }
  if (level.action !== 'open') return { ...state, browse };
  const openedAt = Math.max(state.openedAt, levelIndex);
  return { browse, open: browse.slice(0, openedAt + 1), openedAt };
}

/** 悬停预览：只推进 browse 路径与更深层候选，绝不覆盖 open 唯一真相源。 */
export function selectBrowse(
  state: CascadeState,
  levels: readonly CascadeLevelDef[],
  levelIndex: number,
  optionId: string,
): CascadeState {
  const preview = selectCascade(state, levels, levelIndex, optionId);
  if (preview === state) return state;
  return { ...preview, open: state.open, openedAt: state.openedAt };
}

/** 解析可渲染的级联视图：每一级的候选、选中、诚实高亮与当前打开路径。 */
export function resolveCascade(levels: readonly CascadeLevelDef[], state: CascadeState): CascadeView {
  const browse = state.browse.length === levels.length
    ? state.browse
    : firstPath(levels, state.browse);
  const open = state.open.length === state.openedAt + 1
    ? state.open
    : browse.slice(0, state.openedAt + 1);
  const normalized: CascadeState = { browse, open, openedAt: state.openedAt };
  const levelViews: CascadeLevelView[] = levels.map((level, index) => {
    const options = level.options(browse.slice(0, index));
    const current = browse[index] ?? '';
    const honest = open.slice(0, index + 1).every((id, k) => id === browse[k]);
    const isOpened = honest && normalized.openedAt >= index && level.action === 'open';
    return {
      id: level.id,
      ariaLabel: level.ariaLabel,
      action: level.action,
      options,
      selected: options.some((option) => option.id === current && !option.disabled)
        ? current
        : optionIds(options)[0] ?? '',
      honest,
      opened: isOpened ? open[index] ?? '' : '',
    };
  });
  return { levels: levelViews, state: normalized, openPath: open };
}
