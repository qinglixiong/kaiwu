/**
 * React 客户端薄绑定：只把无头 `ShellClientController` 的快照翻译为 React 节点并做 `createRoot` 挂载。
 * 页签、路由、主题、浮层与事件状态机全部在 `../shell-controller.ts`（与 Vue 客户端共用同一份）。
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { createConsoleShellBinding } from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import { createTopnavShellBinding } from '../../../frontend/shells/implementations/topnav/src/bindings/react.ts';
import { ShellClientController, applyTheme, errorText, specHref } from '../shell-controller.ts';
import type { ClientOverlayEntry, ClientViewEntry, KaiwuAppPayload } from '../shell-controller.ts';
import type { ShellLayoutBinding } from '../../types.ts';
import { REACT_SHELL_BINDINGS } from '../../renderers/react/shell-bindings.ts';
import { createPartitionLayoutBinding } from '../../renderers/react/partition-binding.ts';
import { breakpointResolverFor, partitionLayoutOf } from '../../../frontend/shells/implementations/partition/src/index.ts';

export type { KaiwuAppPayload } from '../shell-controller.ts';
export { applyTheme, splitSpec, tabIdFor, specFromUrl, specFromHref } from '../shell-controller.ts';

const consoleShellBinding = createConsoleShellBinding(React);
const topnavShellBinding = createTopnavShellBinding(React);

export interface ClientAppRuntime {
  pages: Record<string, ClientViewEntry>;
  overlays: Record<string, { view(data: never): unknown }>;
  hosts?: readonly React.ComponentType[];
}

let runtime: ClientAppRuntime = { pages: {}, overlays: {} };

type ShellIconRenderer = (iconId: string, options?: { size?: string; className?: string }) => React.ReactNode;

function iconRenderer(iconNames: Record<string, string>): ShellIconRenderer {
  return (iconId, options) => React.createElement('svg', {
    className: options?.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`,
    'data-size': options?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
  }, React.createElement('use', { href: `#icon-${iconNames[iconId] ?? iconId}` }));
}

function overlayNode(overlay: { kind: string; title: string; data: unknown } | null): React.ReactNode {
  if (overlay === null) return null;
  const view: ClientOverlayEntry | undefined = runtime.overlays[overlay.kind];
  if (view === undefined) return React.createElement('p', { className: 'kw-muted' }, `没有登记 ${overlay.kind} 浮层视图。`);
  return React.createElement(React.Fragment, null, view.view(overlay.data as never) as React.ReactNode);
}

interface AppProps {
  readonly payload: KaiwuAppPayload;
  readonly initialDark: boolean;
  /** 挂载宿主，也是尺寸观察对象。 */
  readonly host?: HTMLElement;
  /** 渲染前同步量到的宿主宽；量不到（宿主还不可见）就留 null，走未测量态。 */
  readonly initialWidth?: number | null;
}

function App({ payload, initialDark, host, initialWidth }: AppProps): React.ReactElement {
  // 断点换算属于「这套布局自己装不装得下」，所以先由载荷里的形态记录还原布局，再派生换算器；
  // 换算器无状态，当前档由控制器按实例持有，迟滞不会串实例。
  const layoutRecord = (payload.model as Record<string, unknown>).layoutRecord;
  const algorithms = ((payload.model as Record<string, unknown>).layout as { layouts?: readonly unknown[] } | undefined)?.layouts ?? [];
  const resolveBreakpoint = React.useMemo(() => {
    if (layoutRecord === undefined) return undefined;
    const layout = partitionLayoutOf(layoutRecord, algorithms);
    const declared = (payload.model as { algorithm?: unknown }).algorithm;
    const algorithmId = typeof declared === 'string' ? declared : layout.defaultLayout;
    const algorithm = layout.layouts.find((entry) => entry.id === algorithmId) ?? layout.layouts[0];
    return algorithm === undefined ? undefined : breakpointResolverFor(layout, algorithm);
  }, [layoutRecord, algorithms, payload.model]);
  const controller = React.useMemo(() => new ShellClientController({
    payload,
    runtime: {
      pages: runtime.pages as unknown as Record<string, ClientViewEntry>,
      overlays: runtime.overlays as unknown as Record<string, ClientOverlayEntry>,
    },
    initialDark,
    initialWidth,
    resolveBreakpoint,
  }), [payload, initialDark, initialWidth, resolveBreakpoint]);
  const snap = React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);

  React.useEffect(() => {
    document.title = `${payload.boot.docTitle ?? 'Kaiwu'} · ${controller.getSnapshot().state.title}`;
    return () => {};
  }, [payload.boot.docTitle, snap.state.title, controller]);

  React.useEffect(() => {
    const cleanup = controller.mount();
    // 观察宿主 content box：窗口不动、侧栏拖动、父级布局变化同样会触发，不只认 viewport resize。
    if (host !== undefined) controller.observeViewport(host);
    return () => { cleanup(); controller.dispose(); };
  }, [controller, host]);

  const { base: activeBase, dataReady, data: pageData } = controller.activePage();
  const dataEntry = runtime.pages[activeBase];
  const pageNode = dataReady
    ? React.createElement(React.Fragment, null,
        dataEntry !== undefined
          ? dataEntry.view(pageData as never) as React.ReactNode
          : React.createElement('div', { className: 'kw-empty' }, React.createElement('p', null, errorText(pageData))),
        (runtime.hosts ?? []).map((Host, index) => React.createElement(Host, { key: `host-${index}` })))
    : null;
  const icon = React.useMemo(() => iconRenderer(payload.iconNames), [payload.iconNames]);
  // 内容区轨道由客户端按同一份页面数据重算：载荷只带结构，不带服务端造好的 detail 元素。
  // 用框架绑定表取布局身份（layoutId / 是否消费多区），与首屏渲染是同一份登记。
  const registeredBinding = REACT_SHELL_BINDINGS[payload.layout];
  // 形态资产：客户端按随载荷下发的形态记录现场装配同一份绑定；既非登记实现也非形态才退回 console。
  const binding = registeredBinding
    ?? (layoutRecord === undefined
      ? (REACT_SHELL_BINDINGS['console'] as ShellLayoutBinding)
      : createPartitionLayoutBinding(
        {
          declaration: (layoutRecord as { declaration: never }).declaration,
          record: layoutRecord,
          algorithms: ((payload.model as Record<string, unknown>).layout as { layouts?: readonly unknown[] } | undefined)?.layouts ?? [],
        },
        payload.layout,
      ));
  // 还没测到宽（宿主不可见）时不编一个档出来：渲染同色占位，等观察器第一次给出非零宽。
  if (resolveBreakpoint !== undefined && snap.viewport.width === null) {
    return React.createElement('div', { className: 'kw-pt kw-pt-pending' }) as React.ReactElement;
  }
  const model = controller.buildModel(pageNode, overlayNode(snap.state.overlay), icon);
  // 外壳由绑定的 `shell()` 出，不再在这里按 layoutId 二选一硬分派：
  // 登记实现与形态资产走同一条出口，客户端与首屏共用一份绑定，换布局不需要改这里。
  return binding.shell(model) as React.ReactElement;
}

export function mountKaiwuApp(options: ClientAppRuntime): void {
  runtime = options;
  const payload = window.__KAIWU_APP__;
  const container = document.getElementById('kaiwu-root');
  if (!payload || !container) return;
  if (location.hash.startsWith('#/') && location.hash.length > 2) {
    try { history.replaceState(null, '', specHref(location.hash.slice(2))); } catch { /* 无历史环境时忽略 */ }
  }
  let savedTheme = 'cockpit';
  try { savedTheme = localStorage.getItem('kaiwu.theme') ?? 'cockpit'; } catch { /* 本地存储不可用时保持默认 */ }
  const dark = savedTheme === 'cockpit-dark';
  if (dark) applyTheme(true);
  // 首帧同步量宿主宽：脚本在 body 末尾执行，root 已参与布局，量不到才留空。
  const initialWidth = container.getBoundingClientRect().width;
  createRoot(container).render(React.createElement(App, { payload, initialDark: dark, host: container, initialWidth }));
  window.requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('kw:app-mounted')));
}
