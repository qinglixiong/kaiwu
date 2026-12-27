/**
 * Right Overlay Host 契约（纯状态，不碰 DOM）。
 * right-overlay 是五区之外的可选覆盖槽位：默认单主面板，模态确认层以后进先出栈叠加；
 * 打开不改变路由/标签身份，关闭后把焦点归还触发控件；脏内容在 Esc/遮罩关闭时先阻断确认。
 */
import { GEOMETRY } from './geometry.ts';

export type OverlayKind = 'assistant' | 'inspector' | 'detail' | 'task' | 'activity' | 'help';
export type OverlayMode = 'overlay' | 'drawer' | 'fullscreen';
export type OverlayCloseReason = 'escape' | 'button' | 'backdrop' | 'route' | 'programmatic';

export interface OverlayPolicy {
  /** 打开时背景内容是否不可交互。 */
  modal: boolean;
  /** 点击遮罩是否关闭（按面板类型声明，不一刀切）。 */
  closeOnBackdrop: boolean;
  minWidth: number;
  maxWidth: number;
}

export const OVERLAY_POLICIES: Readonly<Record<OverlayKind, OverlayPolicy>> = Object.freeze({
  assistant: Object.freeze({ modal: false, closeOnBackdrop: false, minWidth: 360, maxWidth: 480 }),
  inspector: Object.freeze({ modal: false, closeOnBackdrop: true, minWidth: 320, maxWidth: 420 }),
  detail: Object.freeze({ modal: false, closeOnBackdrop: true, minWidth: 320, maxWidth: 420 }),
  task: Object.freeze({ modal: false, closeOnBackdrop: true, minWidth: 360, maxWidth: 480 }),
  activity: Object.freeze({ modal: false, closeOnBackdrop: true, minWidth: 320, maxWidth: 420 }),
  help: Object.freeze({ modal: false, closeOnBackdrop: true, minWidth: 320, maxWidth: 420 }),
});

export interface OverlayRequest {
  kind: OverlayKind;
  /** 稳定资源 ID（project/view/task），不能只依赖显示名称。 */
  resourceId: string;
  context?: Readonly<Record<string, string>>;
  mode?: OverlayMode;
  dirty?: boolean;
  triggerId?: string | null;
}

export interface OverlayEntry {
  id: string;
  kind: OverlayKind;
  resourceId: string;
  context: Readonly<Record<string, string>>;
  mode: OverlayMode;
  modal: boolean;
  closeOnBackdrop: boolean;
  dirty: boolean;
  triggerId: string | null;
}

export interface OverlayState {
  primary: OverlayEntry | null;
  /** 模态确认层栈（后进先出）；不含 primary。 */
  stack: readonly OverlayEntry[];
  sequence: number;
}

export interface OverlayCloseResult {
  state: OverlayState;
  closed: boolean;
  blocked: boolean;
  /** 关闭后应归还焦点的触发控件 ID。 */
  focusTarget: string | null;
}

export const EMPTY_OVERLAY_STATE: OverlayState = Object.freeze({ primary: null, stack: [], sequence: 0 });

function toEntry(request: OverlayRequest, sequence: number, forceModal: boolean): OverlayEntry {
  const policy = OVERLAY_POLICIES[request.kind];
  return {
    id: `${request.kind}:${request.resourceId}:${sequence}`,
    kind: request.kind,
    resourceId: request.resourceId,
    context: Object.freeze({ ...(request.context ?? {}) }),
    mode: request.mode ?? 'overlay',
    modal: forceModal || policy.modal,
    closeOnBackdrop: policy.closeOnBackdrop,
    dirty: request.dirty === true,
    triggerId: request.triggerId ?? null,
  };
}

/** 打开主 Overlay：替换当前主面板并清空模态栈（新上下文不继承旧栈）。 */
export function openOverlay(state: OverlayState, request: OverlayRequest): OverlayState {
  const sequence = state.sequence + 1;
  return { primary: toEntry(request, sequence, false), stack: [], sequence };
}

/** 在当前主面板之上叠加模态层（如关闭脏标签的确认框）。无主面板时退化为打开主面板。 */
export function pushOverlay(state: OverlayState, request: OverlayRequest): OverlayState {
  if (!state.primary) return openOverlay(state, request);
  const sequence = state.sequence + 1;
  return { ...state, stack: [...state.stack, toEntry(request, sequence, true)], sequence };
}

export function topOverlay(state: OverlayState): OverlayEntry | null {
  return state.stack.length ? state.stack[state.stack.length - 1]! : state.primary;
}

/** 关闭最上层可关闭面板：Esc/遮罩遇脏内容阻断；遮罩关闭按面板策略决定。 */
export function closeOverlay(state: OverlayState, reason: OverlayCloseReason = 'button'): OverlayCloseResult {
  const top = topOverlay(state);
  if (!top) return { state, closed: false, blocked: false, focusTarget: null };
  if (reason === 'backdrop' && !top.closeOnBackdrop) {
    return { state, closed: false, blocked: false, focusTarget: null };
  }
  const confirmSensitive = reason === 'escape' || reason === 'backdrop';
  if (confirmSensitive && top.dirty) {
    return { state, closed: false, blocked: true, focusTarget: null };
  }
  if (state.stack.length > 0) {
    const stack = state.stack.slice(0, -1);
    return { state: { ...state, stack }, closed: true, blocked: false, focusTarget: top.triggerId };
  }
  return { state: { ...state, primary: null }, closed: true, blocked: false, focusTarget: top.triggerId };
}

/** 路由/上下文切换时清空全部 Overlay（不归还焦点，由新页面决定焦点）。 */
export function clearOverlays(state: OverlayState): OverlayState {
  if (!state.primary && state.stack.length === 0) return state;
  return { ...state, primary: null, stack: [] };
}

export interface OverlayWidth {
  minWidth: number;
  maxWidth: number;
  /** 抽屉/全屏模式下为 null（铺满可用宽度）。 */
  width: number | null;
}

/** Overlay 宽度：面板类型策略 ∩ 视口 70% 上限 ∩ 壳几何 overlayMin；窄屏/抽屉返回铺满。 */
export function overlayWidthFor(kind: OverlayKind, viewportWidth: number, opts: { drawer?: boolean; mode?: OverlayMode } = {}): OverlayWidth {
  const policy = OVERLAY_POLICIES[kind];
  const g = GEOMETRY.right;
  const maxAllowed = Math.max(g.overlayMin, Math.min(policy.maxWidth, viewportWidth * g.maxRatio));
  const minWidth = Math.min(maxAllowed, Math.max(policy.minWidth, g.overlayMin));
  if (opts.drawer || opts.mode === 'drawer' || opts.mode === 'fullscreen') {
    return { minWidth, maxWidth: maxAllowed, width: null };
  }
  const preferred = Math.min(maxAllowed, Math.max(minWidth, viewportWidth * g.defaultRatio));
  return { minWidth, maxWidth: maxAllowed, width: preferred };
}
