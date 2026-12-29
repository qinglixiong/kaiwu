/**
 * 统一应用客户端入口（标准框架客户端入口）。
 *
 * 文档由服务端用 React 绑定渲染出首屏标记，这里用同一套绑定与同一份视图模型做 hydration，随后由 React 接管：
 * - 外壳状态：页签（打开 / 激活 / 关闭 / 全部关闭）、主题、hash 路由；
 * - 页面宿主：页面标记来自 `/api/page`（服务端同一棵 React 树的投影），只在 React 树里挂载一次，
 *   切换时替换内容，v1 不再由宿主脚本直接改 `innerHTML` 拼页面；
 * - 与仍处迁移期的页面作用域控制器通过 `kw:*` CustomEvent 通信，不共享全局变量。
 *
 * 页面作用域控制器（资产总览量测、工作台、表单提交、浮层触发）将在后续提交并入本入口。
 */
import * as React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { createConsoleShellBinding } from '../../frontend/layouts/console/src/bindings/react.ts';
import { createTopnavShellBinding } from '../../frontend/layouts/topnav/src/bindings/react.ts';
import { installPageScope } from './page-scope.ts';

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
  /** 首屏页面标记：服务端同一棵 React 树的投影，hydration 时原样复用。 */
  pageMarkup: string;
  /** 图标 id → sprite 内符号名；客户端渲染图标不再依赖服务端目录扫描。 */
  iconNames: Record<string, string>;
  boot: BootPayload;
  /** 当前路由（与 hash 一致），用于首屏与水合期一致性比较。 */
  route: string;
}

interface AppState {
  /** 当前激活的路由规格（可带查询参数）。 */
  spec: string;
  pageMarkup: string;
  title: string;
  tabs: TabView[];
}

declare global {
  interface Window {
    __KAIWU_APP__?: KaiwuAppPayload;
    __KAIWU_BOOT__?: BootPayload;
  }
}

const CONTEXT_KEY = 'local';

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
    pageMarkup: payload.pageMarkup,
    title: payload.boot.title,
    tabs: initialTabs(payload),
  }));
  const [dark, setDark] = React.useState(initialDark);
  const icon = React.useMemo(() => iconRenderer(payload.iconNames), [payload.iconNames]);
  const stateRef = React.useRef(state);
  stateRef.current = state;

  const load = React.useCallback(async (spec: string, options: { reuseActiveTab?: boolean; hash?: boolean } = {}): Promise<void> => {
    const { base, query } = splitSpec(spec);
    const url = `/api/page?route=${encodeURIComponent(base)}${query ? `&${query}` : ''}&layout=${encodeURIComponent(payload.boot.layout ?? payload.layout)}`;
    let data: { title?: string; html?: string; error?: string };
    try {
      const res = await fetch(url);
      data = await res.json() as { title?: string; html?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? '页面加载失败');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setState((prev) => ({ ...prev, spec, pageMarkup: `<div class="kw-empty"><p>${message.replace(/[<>&]/g, '')}</p></div>` }));
      return;
    }
    const title = data.title ?? base;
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
      return { spec, pageMarkup: data.html ?? '', title, tabs: markActive(tabs, spec) };
    });
    if (options.hash !== false) {
      try { history.replaceState(null, '', `#/${spec}`); } catch { /* 无历史环境时忽略 */ }
    }
    document.dispatchEvent(new CustomEvent('kw:page-changed', { detail: { route: spec } }));
  }, [payload.boot.layout, payload.boot.routeIcons, payload.layout]);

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
    document.addEventListener('click', onThemeClick);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      document.removeEventListener('kw:navigate', onNavigate);
      document.removeEventListener('kw:route-param', onRetarget);
      document.removeEventListener('kw:tabs-close', onTabClose);
      document.removeEventListener('kw:tabs-close-all', onTabCloseAll);
      document.removeEventListener('click', onThemeClick);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [dark, load, retarget]);

  React.useEffect(() => {
    document.title = `${payload.boot.docTitle ?? 'Kaiwu'} · ${state.title}`;
  }, [payload.boot.docTitle, state.title]);

  const model: Record<string, unknown> = {
    ...payload.model,
    tabs: state.tabs,
    pageMarkup: state.pageMarkup,
    topActions: themeActions(payload.model, dark),
    icon,
  };

  if (payload.layout === 'topnav') {
    const { TopnavShell } = createTopnavShellBinding(React);
    return React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, model) as React.ReactElement;
  }
  const { ConsoleShell } = createConsoleShellBinding(React);
  return React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, model) as React.ReactElement;
}

installPageScope();

const payload = window.__KAIWU_APP__;
const container = document.getElementById('kaiwu-root');
if (payload && container) {
  let savedTheme = 'cockpit';
  try { savedTheme = localStorage.getItem('kaiwu.theme') ?? 'cockpit'; } catch { /* 本地存储不可用时保持默认 */ }
  const dark = savedTheme === 'cockpit-dark';
  if (dark) applyTheme(true);
  hydrateRoot(container, React.createElement(App, { payload, initialDark: dark }));
}
