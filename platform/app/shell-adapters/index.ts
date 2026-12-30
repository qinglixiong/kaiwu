/**
 * 外壳适配器登记：一套布局的外壳以何种宿主形态落进文档，一类一家。
 *
 * 契约 `shell-slots` 的布局声明允许 `adapter: native | web-component | iframe`，
 * 这里把三类位置都留全：`available` 已接线，`reserved` 位置已留、实现未到，被选中即抛错。
 */
import type { ShellAdapterKind } from '../../public/contracts/shell-slots/src/index.ts';
import { nativeShellAdapter } from './native/index.ts';
import { webComponentShellAdapter } from './web-component/index.ts';
import { iframeShellAdapter } from './iframe/index.ts';

/** 实现状态：`available` 可用；`reserved` 位置已留、实现未到。 */
export type ShellAdapterStatus = 'available' | 'reserved';

export interface ShellAdapter {
  readonly kind: ShellAdapterKind;
  readonly status: ShellAdapterStatus;
  /** 外壳在文档里的承载形态：原生 DOM 直接进文档流、自定义元素、独立 frame。 */
  readonly hostShape: 'document' | 'custom-element' | 'frame';
  readonly reservedReason?: string;
}

export const SHELL_ADAPTERS: Readonly<Record<ShellAdapterKind, ShellAdapter>> = {
  native: nativeShellAdapter,
  'web-component': webComponentShellAdapter,
  iframe: iframeShellAdapter,
};

export { nativeShellAdapter } from './native/index.ts';

export const DEFAULT_SHELL_ADAPTER_KIND: ShellAdapterKind = 'native';

/** 解析布局声明的壳适配器；未声明按 native，保留位被选中直接抛错、不静默降级。 */
export function resolveShellAdapter(kind?: string | null): ShellAdapter {
  if (kind === undefined || kind === null || kind === '') return SHELL_ADAPTERS[DEFAULT_SHELL_ADAPTER_KIND];
  const adapter = SHELL_ADAPTERS[kind as ShellAdapterKind];
  if (!adapter) throw new Error(`未知的外壳适配器 ${kind}：可选 ${Object.keys(SHELL_ADAPTERS).join(' / ')}`);
  if (adapter.status === 'reserved') throw new Error(adapter.reservedReason ?? `外壳适配器 ${kind} 是保留位`);
  return adapter;
}

export function availableShellAdapters(): readonly ShellAdapter[] {
  return Object.values(SHELL_ADAPTERS).filter((adapter) => adapter.status === 'available');
}
