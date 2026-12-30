/**
 * 统一应用客户端入口（标准框架客户端入口）。
 *
 * 文档由服务端用 React 绑定渲染出首屏标记，这里用同一套绑定与同一份视图模型做 hydration，随后由 React 接管：
 * - 外壳状态：页签（打开 / 激活 / 关闭 / 全部关闭）、主题、hash 路由；
 * - 页面宿主：页面标记来自 `/api/page`（服务端同一棵 React 树的投影），只在 React 树里挂载一次，
 *   切换时替换内容，v1 不再由宿主脚本直接改 `innerHTML` 拼页面；
 * - 页面交互（轻提示、悬浮提示、表单提交与确认、资产总览量测、资产工作台）由组件持有，
 *   组件之间只通过 `kw:*` CustomEvent 通信，不共享全局变量。
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { createConsoleShellBinding } from '../../frontend/layouts/console/src/bindings/react.ts';
import { createTopnavShellBinding } from '../../frontend/layouts/topnav/src/bindings/react.ts';
import { PageHost } from './page-host.ts';
import { AssetOverviewHost, AssetWorkbenchHost } from './previews.ts';
import { CLIENT_PAGES } from './pages.ts';
import { CLIENT_OVERLAYS } from './overlays.ts';

type ShellIconRenderer = (iconId: string, options?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) => unknown;

interface TabView {
  id: string;
  viewId: string;
  title: string;
  iconId?: string;
  pinned?: boolean;
  active?: boolean;
}

interface BootPayload {
  route: string;
  title: string;
  docTitle?: string;
  layout?: string;
  routeIcons?: Record<string, string>;
  icons?: Record<string, string>;
}

export interface KaiwuAppPayload {
  layout: 'console' | 'topnav';
  /** 外壳视图模型：可直接序列化的布局绑定入参（不含函数、页面节点与浮层节点）。 */
  model: Record<string, unknown>;
  /** 首屏页面装载结果：客户端用同一份视图渲染，不消费任何 HTML 字符串。 */
  page?: PagePayload;
  /** 图标 id → sprite 内符号名；客户端渲染图标不再依赖服务端目录扫描。 */
  iconNames: Record<string, string>;
  boot: BootPayload;
  /** 当前路由（与 hash 一致），用于首屏与水合期一致性比较。 */
  route: string;
}

type PagePayload = { mode: 'data'; title: string; data: unknown };

interface AppState {
  /** 当前激活的路由规格（可带查询参数）。 */
  spec: string;
  page: PagePayload;
  title: string;
  tabs: TabView[];
  /** 路由切换后的结构化导航（来自 /api/navigation），由组件重渲染侧栏，不回写 DOM。 */
  nav: { sections?: unknown; context?: unknown } | null;
  /** 右浮层：外壳模型持有显隐与内容，触发点只派发事件。 */
  overlay: { kind: string; title: string; data: unknown } | null;
}

declare global {
  interface Window {
    __KAIWU_APP__?: KaiwuAppPayload;
    __KAIWU_BOOT__?: BootPayload;
  }
}

const CONTEXT_KEY = 'local';

/** 浮层节点：按 `kind` 取同一份视图渲染；未登记的类型给文本提示，不注入 HTML。 */
function overlayNode(overlay: { kind: string; title: string; data: unknown }): React.ReactNode {
  const view = CLIENT_OVERLAYS[overlay.kind];
  if (view === undefined) return React.createElement('p', { className: 'kw-muted' }, `没有登记 ${overlay.kind} 浮层视图。`);
  return React.createElement(React.Fragment, null, view.view(overlay.data as never));
}

/** 页面数据出错时的提示文案：客户端不注入 HTML 字符串，只用文本节点说明原因。 */
function errorText(data: unknown): string {
  if (typeof data === 'object' && data !== null && typeof (data as { __error?: unknown }).__error === 'string') return (data as { __error: string }).__error;
  return '页面数据不可用。';
}

function splitSpec(spec: string): { base: string; query: string } {
  const [base = '', ...rest] = spec.split('?');
  return { base: base || 'workbench.home', query: rest.join('?') };
}

function tabIdFor(spec: string): string {
  return `${CONTEXT_KEY}::${spec}`;
}

function initialTabs(payload: KaiwuAppPayload): TabView[] {
  const raw = Array.isArray(payload.model.tabs) ? (payload.model.tabs as TabView[]) : [];
  if (raw.length > 0) return raw.map((tab) => ({ ...tab }));
  return [{ id: tabIdFor(payload.route), viewId: payload.route, title: payload.boot.title, iconId: 'home', active: true }];
}

function markActive(tabs: readonly TabView[], spec: string): TabView[] {
  const id = tabIdFor(spec);
  return tabs.map((tab) => ({ ...tab, active: tab.id === id }));
}

function iconRenderer(iconNames: Record<string, string>): ShellIconRenderer {
  return (iconId, options) => React.createElement('svg', {
    className: options?.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`,
    'data-size': options?.size ?? 'md',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  }, React.createElement('use', { href: `#icon-${iconNames[iconId] ?? iconId}` }));
}

function themeActions(model: Record<string, unknown>, dark: boolean): unknown[] {
  const existing = Array.isArray(model.topActions) ? (model.topActions as Array<Record<string, unknown>>) : [];
  return existing.map((item) => (item.id === 'theme'
    ? { ...item, label: dark ? '浅色' : '深色', iconId: dark ? 'sun' : 'moon', pressed: dark }
    : item));
}

function applyTheme(dark: boolean): void {
  document.documentElement.dataset.theme = dark ? 'cockpit-dark' : 'cockpit';
  try { localStorage.setItem('kaiwu.theme', dark ? 'cockpit-dark' : 'cockpit'); } catch { /* 本地存储不可用时不阻断主题 */ }
}

function App({ payload, initialDark }: { payload: KaiwuAppPayload; initialDark: boolean }): React.ReactElement {
  const [state, setState] = React.useState<AppState>(() => ({
    spec: payload.route,
    page: payload.page ?? { mode: 'data', title: '', data: undefined },
    title: payload.boot.title,
    tabs: initialTabs(payload),
    nav: null,
    overlay: null,
  }));
  const [dark, setDark] = React.useState(initialDark);
  const icon = React.useMemo(() => iconRenderer(payload.iconNames), [payload.iconNames]);
  const stateRef = React.useRef(state);
  stateRef.current = state;

  // 导航随路由刷新：结构化导航由布局重新计算，组件据此重渲染侧栏与上下文块。
  const refreshNav = React.useCallback(async (base: string, query: string): Promise<void> => {
    const queryString = `${query ? `&${query}` : ''}&layout=${encodeURIComponent(payload.boot.layout ?? payload.layout)}`;
    try {
      const res = await fetch(`/api/navigation?route=${encodeURIComponent(base)}${queryString}`);
      if (!res.ok) return;
      const body = await res.json() as { navSections?: unknown; navContext?: unknown };
      setState((prev) => ({ ...prev, nav: { sections: body.navSections, context: body.navContext } }));
    } catch { /* 导航刷新失败不阻断页面切换 */ }
  }, [payload.boot.layout, payload.layout]);

  const load = React.useCallback(async (spec: string, options: { reuseActiveTab?: boolean; hash?: boolean } = {}): Promise<void> => {
    const { base, query } = splitSpec(spec);
    const queryString = `${query ? `&${query}` : ''}&layout=${encodeURIComponent(payload.boot.layout ?? payload.layout)}`;
    const dataPage = CLIENT_PAGES[base];
    let next: PagePayload;
    let title = base;
    try {
      if (dataPage !== undefined) {
        // 数据化页面：只取数据，视图由客户端用同一份组件渲染，不再拉 HTML。
        const res = await fetch(`/api/data?route=${encodeURIComponent(base)}${queryString}`);
        const body = await res.json() as { title?: string; data?: unknown; error?: string };
        if (!res.ok) throw new Error(body.error ?? '页面数据加载失败');
        title = body.title ?? base;
        next = { mode: 'data', title, data: body.data };
      } else {
        throw new Error(`页面 ${base} 没有登记客户端视图，无法渲染。`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setState((prev) => ({ ...prev, spec, page: { mode: 'data', title: base, data: { __error: message } } }));
      return;
    }
    const routeIcons = payload.boot.routeIcons ?? {};
    // 页签一律基于最新状态推导，避免关闭页签与加载页面并发时把旧页签写回。
    setState((prev) => {
      const id = tabIdFor(spec);
      const found = prev.tabs.find((tab) => tab.id === id);
      const activeIndex = options.reuseActiveTab === true ? prev.tabs.findIndex((tab) => tab.active) : -1;
      const reused = found ?? (activeIndex >= 0 ? prev.tabs[activeIndex] : undefined);
      const tab: TabView = reused === undefined
        ? { id, viewId: spec, title, iconId: routeIcons[base] ?? 'home', pinned: false }
        : { ...reused, id, viewId: spec, title, iconId: routeIcons[base] ?? reused.iconId ?? 'home' };
      const tabs = reused === undefined
        ? [...prev.tabs, tab]
        : prev.tabs.map((item) => (item === reused ? tab : item));
      return { ...prev, spec, page: next, title, tabs: markActive(tabs, spec) };
    });
    if (options.hash !== false) {
      try { history.replaceState(null, '', `#/${spec}`); } catch { /* 无历史环境时忽略 */ }
    }
    void refreshNav(base, query);
    document.dispatchEvent(new CustomEvent('kw:page-changed', { detail: { route: spec } }));
  }, [refreshNav, payload.boot.routeIcons]);

  const retarget = React.useCallback((spec: string): void => {
    const current = stateRef.current;
    const activeIndex = current.tabs.findIndex((tab) => tab.active);
    if (activeIndex < 0) return;
    const routeIcons = payload.boot.routeIcons ?? {};
    const id = tabIdFor(spec);
    const tabs = current.tabs.map((tab, index) => (index === activeIndex
      ? { ...tab, id, viewId: spec, iconId: routeIcons[splitSpec(spec).base] ?? tab.iconId ?? 'home' }
      : tab));
    setState({ ...current, spec, tabs });
  }, [payload.boot.routeIcons]);

  React.useEffect(() => {
    // 服务端拿不到 hash：首屏按请求路由渲染，客户端接管后必须改认 hash 里的目标路由，直接命中深链。
    const hashSpec = location.hash.startsWith('#/') ? location.hash.slice(2) : '';
    if (hashSpec !== '' && hashSpec !== payload.route) void load(hashSpec, { hash: false });
    const onNavigate = (event: Event): void => {
      const detail = (event as CustomEvent<{ spec?: string; reuseActiveTab?: boolean }>).detail ?? {};
      if (!detail.spec) return;
      void load(detail.spec, { reuseActiveTab: detail.reuseActiveTab === true });
    };
    const onRetarget = (event: Event): void => {
      const detail = (event as CustomEvent<{ spec?: string }>).detail ?? {};
      if (detail.spec) retarget(detail.spec);
    };
    const onTabClose = (event: Event): void => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;
      const current = stateRef.current;
      const index = current.tabs.findIndex((tab) => tab.id === id);
      const closing = index < 0 ? undefined : current.tabs[index];
      if (closing === undefined || closing.pinned) return;
      const tabs = current.tabs.filter((tab) => tab.id !== id);
      if (!closing.active) {
        setState({ ...current, tabs });
        return;
      }
      const next = tabs[Math.min(index, tabs.length - 1)];
      setState((prev) => ({ ...prev, tabs: prev.tabs.filter((tab) => tab.id !== id), spec: next?.viewId ?? 'workbench.home' }));
      void load(next?.viewId ?? 'workbench.home');
    };
    const onTabCloseAll = (): void => {
      const current = stateRef.current;
      const pinned = current.tabs.filter((tab) => tab.pinned);
      const next = pinned[pinned.length - 1];
      setState((prev) => ({ ...prev, tabs: prev.tabs.filter((tab) => tab.pinned), spec: next?.viewId ?? 'workbench.home' }));
      void load(next?.viewId ?? 'workbench.home');
    };
    const onNavRefresh = (event: Event): void => {
      const detail = (event as CustomEvent<{ sections?: unknown; context?: unknown }>).detail ?? {};
      setState((prev) => ({ ...prev, nav: { sections: detail.sections, context: detail.context } }));
    };
    const openOverlay = async (kind: string, resourceId: string): Promise<void> => {
      try {
        const res = await fetch(`/api/overlay?kind=${encodeURIComponent(kind)}&resourceId=${encodeURIComponent(resourceId)}`);
        if (!res.ok) return;
        const body = await res.json() as { title?: string; data?: unknown };
        setState((prev) => ({ ...prev, overlay: { kind, title: body.title ?? '详情', data: body.data } }));
      } catch { /* 浮层取数失败保持关闭 */ }
    };
    const onOverlayTrigger = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-overlay-kind]') : null;
      if (target === null) return;
      event.preventDefault();
      void openOverlay(target.getAttribute('data-overlay-kind') ?? '', target.getAttribute('data-resource-id') ?? '');
    };
    const onOverlayClose = (): void => setState((prev) => (prev.overlay === null ? prev : { ...prev, overlay: null }));
    const onOverlayKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setState((prev) => (prev.overlay === null ? prev : { ...prev, overlay: null }));
    };
    const onHashChange = (): void => {
      const spec = location.hash.startsWith('#/') ? location.hash.slice(2) : '';
      if (!spec || spec === stateRef.current.spec) return;
      void load(spec, { hash: false });
    };
    const onThemeClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-top-action="theme"]') : null;
      if (!target) return;
      event.preventDefault();
      const next = !dark;
      applyTheme(next);
      setDark(next);
    };
    document.addEventListener('kw:navigate', onNavigate);
    document.addEventListener('kw:route-param', onRetarget);
    document.addEventListener('kw:tabs-close', onTabClose);
    document.addEventListener('kw:tabs-close-all', onTabCloseAll);
    document.addEventListener('kw:nav-refresh', onNavRefresh);
    document.addEventListener('click', onOverlayTrigger);
    document.addEventListener('kw:overlay-close', onOverlayClose);
    document.addEventListener('keydown', onOverlayKey);
    document.addEventListener('click', onThemeClick);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      document.removeEventListener('kw:navigate', onNavigate);
      document.removeEventListener('kw:route-param', onRetarget);
      document.removeEventListener('kw:tabs-close', onTabClose);
      document.removeEventListener('kw:tabs-close-all', onTabCloseAll);
      document.removeEventListener('kw:nav-refresh', onNavRefresh);
      document.removeEventListener('click', onOverlayTrigger);
      document.removeEventListener('kw:overlay-close', onOverlayClose);
      document.removeEventListener('keydown', onOverlayKey);
      document.removeEventListener('click', onThemeClick);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [dark, load, retarget]);

  React.useEffect(() => {
    document.title = `${payload.boot.docTitle ?? 'Kaiwu'} · ${state.title}`;
  }, [payload.boot.docTitle, state.title]);

  // 挂载后一次性收口：先按地址栏深链接取数，csr 首屏再补当前路由的数据。
  const bootstrapped = React.useRef(false);
  React.useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    const deepLink = location.hash.startsWith('#/') ? location.hash.slice(2) : '';
    if (deepLink && deepLink !== stateRef.current.spec) {
      void load(deepLink, { hash: false });
      return;
    }
    if (stateRef.current.page.mode === 'data' && stateRef.current.page.data === undefined) {
      void load(stateRef.current.spec, { hash: false });
    }
  }, [load]);

  const { base: activeBase } = splitSpec(state.spec);
  const dataEntry = state.page.mode === 'data' ? CLIENT_PAGES[activeBase] : undefined;
  const pageData = state.page.mode === 'data' ? state.page.data : undefined;
  // 数据未到位（csr 首屏或导航中）时不渲染视图，等 /api/data 回来再出内容，避免用空数据渲染。
  const pageNode = state.page.mode === 'data' && state.page.data !== undefined
    ? React.createElement(React.Fragment, null,
        dataEntry !== undefined
          ? dataEntry.view(pageData as never)
          : React.createElement('div', { className: 'kw-empty' }, React.createElement('p', null, errorText(pageData))),
        React.createElement(PageHost, { key: 'page-host' }),
        React.createElement(AssetWorkbenchHost, { key: 'asset-workbench' }),
        React.createElement(AssetOverviewHost, { key: 'asset-overview' }))
    : null;
  const model: Record<string, unknown> = {
    ...payload.model,
    tabs: state.tabs,
    ...(state.nav === null ? {} : { navSections: state.nav.sections, navContext: state.nav.context }),
    page: pageNode,
    topActions: themeActions(payload.model, dark),
    overlayOpen: state.overlay !== null,
    ...(state.overlay === null
      ? { overlay: null }
      : { overlayTitle: state.overlay.title, overlay: overlayNode(state.overlay) }),
    icon,
  };

  if (payload.layout === 'topnav') {
    const { TopnavShell } = createTopnavShellBinding(React);
    return React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, model) as React.ReactElement;
  }
  const { ConsoleShell } = createConsoleShellBinding(React);
  return React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, model) as React.ReactElement;
}


const payload = window.__KAIWU_APP__;
const container = document.getElementById('kaiwu-root');
if (payload && container) {
  let savedTheme = 'cockpit';
  try { savedTheme = localStorage.getItem('kaiwu.theme') ?? 'cockpit'; } catch { /* 本地存储不可用时保持默认 */ }
  const dark = savedTheme === 'cockpit-dark';
  if (dark) applyTheme(true);
  // 首屏标记由服务端产出、客户端用同一份视图模型接管：不依赖 DOM 逐字节相等，
  // 因而不会被预览/调试环境注入的标注属性或文本节点改写打断。
  createRoot(container).render(React.createElement(App, { payload, initialDark: dark }));
  // 首屏由框架接管后，页面作用域控制器再对最终 DOM 做一次量测与接线。
  window.requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('kw:app-mounted')));
}
