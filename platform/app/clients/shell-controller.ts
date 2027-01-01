/**
 * 无头应用壳客户端控制器（Headless Shell Client Controller）：持有路由、页签、导航、
 * 主题与浮层的全部客户端状态机和 DOM 事件接线，不 import React 也不 import Vue。
 * 路由口径（resolveRoutePath / tabIdFor / initialTabs）与历史 React 客户端完全同源。
 */
import { resolveRoutePath, specHref } from '../links.ts';
import type { ShellBreakpoint } from '../../public/contracts/shell-slots/src/index.ts';

export { specHref } from '../links.ts';

export interface BootPayload {
  route: string;
  title: string;
  docTitle?: string;
  layout?: string;
  routeIcons?: Record<string, string>;
  icons?: Record<string, string>;
}

export interface PagePayload {
  mode: 'data' | 'html';
  title: string;
  data?: unknown;
  html?: string;
  route: string;
}

export interface TabView {
  id: string;
  viewId: string;
  title: string;
  iconId?: string;
  pinned?: boolean;
  active?: boolean;
}

export interface AppState {
  spec: string;
  page: PagePayload;
  title: string;
  tabs: TabView[];
  nav: { sections?: unknown; context?: unknown } | null;
  overlay: { kind: string; title: string; data: unknown } | null;
}

/**
 * 宿主尺寸这一档：`width` 是宿主 content box 的实测宽，`breakpoint` 由它按每套布局自己的
 * 最小可用宽解析出来。两者同时为 `null` 才是「还没测到」——不许把未测量伪装成 desktop。
 */
export interface ShellViewport {
  readonly width: number | null;
  readonly breakpoint: ShellBreakpoint | null;
}

export interface ShellClientSnapshot {
  readonly state: AppState;
  readonly dark: boolean;
  readonly viewport: ShellViewport;
}

export interface KaiwuAppPayload {
  layout: string;
  model: Record<string, unknown>;
  page?: { mode: 'data'; title: string; data: unknown; route?: string };
  iconNames: Record<string, string>;
  boot: BootPayload;
  route: string;
}

export interface ClientViewEntry {
  view(data: never): unknown;
}

export interface ClientOverlayEntry {
  view(data: never): unknown;
}

export interface ShellClientRuntime {
  readonly pages: Record<string, ClientViewEntry>;
  readonly overlays: Record<string, ClientOverlayEntry>;
  /** 未登记客户端视图的页面允许回退拉取 `/api/page` HTML 片段（供未全量客户端化的控制台模块）。 */
  readonly htmlFallback?: boolean;
}

declare global {
  interface Window {
    __KAIWU_APP__?: KaiwuAppPayload;
    __KAIWU_BOOT__?: BootPayload;
  }
}

const CONTEXT_KEY = 'local';

export function splitSpec(spec: string): { base: string; query: string } {
  const [base = '', ...rest] = spec.split('?');
  return { base: base || 'workbench.home', query: rest.join('?') };
}

export function tabIdFor(spec: string): string {
  return `${CONTEXT_KEY}::${spec}`;
}

export function markActive(tabs: readonly TabView[], spec: string): TabView[] {
  const id = tabIdFor(spec);
  return tabs.map((tab) => ({ ...tab, active: tab.id === id }));
}

export function initialTabs(payload: KaiwuAppPayload): TabView[] {
  const raw = Array.isArray(payload.model.tabs) ? (payload.model.tabs as TabView[]) : [];
  if (raw.length > 0) return raw.map((tab) => ({ ...tab }));
  return [{ id: tabIdFor(payload.route), viewId: payload.route, title: payload.boot.title, iconId: 'home', active: true }];
}

export function specFromUrl(url: URL, routeIds: readonly string[]): string {
  const hit = resolveRoutePath(url.pathname, routeIds);
  if (hit === null) return '';
  return url.search === '' ? hit.routeId : `${hit.routeId}${url.search}`;
}

export function specFromHref(href: string, routeIds: readonly string[]): string | null {
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/api/') || href.startsWith('/assets/')) return null;
  let url: URL;
  try { url = new URL(href, location.origin); } catch { return null; }
  if (url.origin !== location.origin) return null;
  const hit = resolveRoutePath(url.pathname, routeIds);
  if (hit === null) return null;
  return url.search === '' ? hit.routeId : `${hit.routeId}${url.search}`;
}

export function themeActions(model: Record<string, unknown>, dark: boolean): unknown[] {
  const existing = Array.isArray(model.topActions) ? (model.topActions as Array<Record<string, unknown>>) : [];
  return existing.map((item) => (item.id === 'theme'
    ? { ...item, label: dark ? '浅色' : '深色', iconId: dark ? 'sun' : 'moon', pressed: dark }
    : item));
}

export function applyTheme(dark: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = dark ? 'cockpit-dark' : 'cockpit';
  try { localStorage.setItem('kaiwu.theme', dark ? 'cockpit-dark' : 'cockpit'); } catch { /* 本地存储不可用时不阻断主题 */ }
}

export function errorText(data: unknown): string {
  if (typeof data === 'object' && data !== null && typeof (data as { __error?: unknown }).__error === 'string') return (data as { __error: string }).__error;
  return '页面数据不可用。';
}

export interface ShellClientControllerOptions {
  readonly payload: KaiwuAppPayload;
  readonly runtime: ShellClientRuntime;
  readonly initialDark: boolean;
  readonly fetchImpl?: typeof fetch;
  /** 首帧同步量到的宿主宽；给不出就留空，由 ResizeObserver 第一次回调补上。 */
  readonly initialWidth?: number | null | undefined;
  /**
   * 宽 → 档 的换算。外层布局（console/topnav）没有断点概念时可以不传，此时 `breakpoint` 恒为 null。
   * 换算本身无状态：当前档由控制器按实例持有，所以迟滞不会跨实例串味。
   */
  readonly resolveBreakpoint?: ((width: number, current: ShellBreakpoint | null) => ShellBreakpoint) | undefined;
}

/** 宽 0 或非法值都算「没测到」：隐藏的宿主不该被当成窄屏。 */
function measuredWidthOf(value: number | null | undefined): number | null {
  return value === null || value === undefined || !Number.isFinite(value) || value <= 0 ? null : value;
}

export class ShellClientController {
  private readonly payload: KaiwuAppPayload;
  private readonly runtime: ShellClientRuntime;
  private readonly doFetch: typeof fetch;
  private snapshot: ShellClientSnapshot;
  private readonly resolveBreakpoint: ((width: number, current: ShellBreakpoint | null) => ShellBreakpoint) | undefined;
  private readonly listeners = new Set<() => void>();
  private cleanupFns: (() => void)[] = [];

  constructor(options: ShellClientControllerOptions) {
    this.payload = options.payload;
    this.runtime = options.runtime;
    this.doFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.resolveBreakpoint = options.resolveBreakpoint;
    const { payload, initialDark } = options;
    const initialWidth = measuredWidthOf(options.initialWidth);
    this.snapshot = {
      dark: initialDark,
      viewport: {
        width: initialWidth,
        breakpoint: initialWidth === null ? null : this.breakpointAt(initialWidth, null),
      },
      state: {
        spec: payload.route,
        page: payload.page === undefined
          ? { mode: 'data', title: '', data: undefined, route: payload.route }
          : { mode: 'data', title: payload.page.title, data: payload.page.data, route: payload.page.route ?? payload.route },
        title: payload.boot.title,
        tabs: initialTabs(payload),
        nav: null,
        overlay: null,
      },
    };
  }

  getSnapshot = (): ShellClientSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private emit(patch: { dark?: boolean; state?: AppState; viewport?: ShellViewport }): void {
    this.snapshot = {
      dark: patch.dark ?? this.snapshot.dark,
      state: patch.state ?? this.snapshot.state,
      viewport: patch.viewport ?? this.snapshot.viewport,
    };
    for (const listener of this.listeners) listener();
  }

  /** 换算一次档位；没配换算器时不给档位，也不编一个 desktop 出来。 */
  private breakpointAt(width: number, current: ShellBreakpoint | null): ShellBreakpoint | null {
    return this.resolveBreakpoint === undefined ? null : this.resolveBreakpoint(width, current);
  }

  /**
   * 写入一次实测宽。
   *
   * 宽没变就什么都不做；宽变 0（宿主被隐藏/移出文档）退回未测量态，重新出现时按新宽度重新判档、
   * 不继承隐藏前的迟滞——这是「隐藏后重新显示要重新测量」的实现口径。
   */
  setViewportWidth(width: number | null): void {
    const next = measuredWidthOf(width);
    const prev = this.snapshot.viewport;
    if (prev.width === next) return;
    this.emit({ viewport: { width: next, breakpoint: next === null ? null : this.breakpointAt(next, prev.breakpoint) } });
  }

  /** 观察宿主尺寸；每个控制器各管一个观察器，卸载时随 `dispose()` 一并断开。 */
  observeViewport(host: HTMLElement): void {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry === undefined) return;
      // content box：与轨道分配、形态判定用的是同一个口径（不含 padding / border / 滚动条）。
      this.setViewportWidth(entry.contentRect.width);
    });
    observer.observe(host);
    this.cleanupFns.push(() => { observer.disconnect(); });
  }

  private patchState(updater: (prev: AppState) => AppState): void {
    this.emit({ dark: this.snapshot.dark, state: updater(this.snapshot.state) });
  }

  private setDark(dark: boolean): void {
    this.emit({ dark, state: this.snapshot.state });
  }

  private routeIds(): string[] {
    return Object.keys(this.runtime.pages);
  }

  private routeQuery(query: string): string {
    const layout = this.payload.boot.layout ?? this.payload.layout;
    return `${query ? `&${query}` : ''}&layout=${encodeURIComponent(layout)}`;
  }

  private async refreshNav(base: string, query: string): Promise<void> {
    try {
      const res = await this.doFetch(`/api/navigation?route=${encodeURIComponent(base)}${this.routeQuery(query)}`);
      if (!res.ok) return;
      const body = await res.json() as { navSections?: unknown; navContext?: unknown };
      this.patchState((prev) => ({ ...prev, nav: { sections: body.navSections, context: body.navContext } }));
    } catch { /* 导航刷新失败不阻断页面切换 */ }
  }

  load = async (spec: string, options: { reuseActiveTab?: boolean; history?: 'push' | 'replace' | 'none' } = {}): Promise<void> => {
    const { base, query } = splitSpec(spec);
    const dataPage = this.runtime.pages[base];
    let next: PagePayload;
    let title = base;
    try {
      if (dataPage !== undefined) {
        const res = await this.doFetch(`/api/data?route=${encodeURIComponent(base)}${this.routeQuery(query)}`);
        const body = await res.json() as { title?: string; data?: unknown; error?: string };
        if (!res.ok) throw new Error(body.error ?? '页面数据加载失败');
        title = body.title ?? base;
        next = { mode: 'data', title, data: body.data, route: base };
      } else if (this.runtime.htmlFallback === true) {
        const res = await this.doFetch(`/api/page?route=${encodeURIComponent(base)}${this.routeQuery(query)}`);
        const body = await res.json() as { title?: string; html?: string; error?: string };
        if (!res.ok) throw new Error(body.error ?? '页面加载失败');
        title = body.title ?? base;
        next = { mode: 'html', title, html: body.html ?? '', route: base };
      } else {
        throw new Error(`页面 ${base} 没有登记客户端视图，无法渲染。`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.patchState((prev) => ({ ...prev, spec, page: { mode: 'data', title: base, data: { __error: message }, route: base } }));
      return;
    }
    const routeIcons = this.payload.boot.routeIcons ?? {};
    this.patchState((prev) => {
      const id = tabIdFor(spec);
      const found = prev.tabs.find((tab) => tab.id === id);
      const activeIndex = options.reuseActiveTab === true ? prev.tabs.findIndex((tab) => tab.active) : -1;
      const reused = found ?? (activeIndex >= 0 ? prev.tabs[activeIndex] : undefined);
      const tab: TabView = reused === undefined
        ? { id, viewId: spec, title, iconId: routeIcons[base] ?? 'home', pinned: false }
        : { ...reused, id, viewId: spec, title, iconId: routeIcons[base] ?? reused.iconId ?? 'home' };
      const tabs = reused === undefined ? [...prev.tabs, tab] : prev.tabs.map((item) => (item === reused ? tab : item));
      return { ...prev, spec, page: next, title, tabs: markActive(tabs, spec) };
    });
    if (options.history !== 'none') {
      try { history[options.history === 'replace' ? 'replaceState' : 'pushState'](null, '', specHref(spec)); } catch { /* 无历史环境时忽略 */ }
    }
    void this.refreshNav(base, query);
    document.dispatchEvent(new CustomEvent('kw:page-changed', { detail: { route: spec } }));
  };

  retarget(spec: string): void {
    const current = this.snapshot.state;
    const activeIndex = current.tabs.findIndex((tab) => tab.active);
    if (activeIndex < 0) return;
    const routeIcons = this.payload.boot.routeIcons ?? {};
    const id = tabIdFor(spec);
    const tabs = current.tabs.map((tab, index) => (index === activeIndex
      ? { ...tab, id, viewId: spec, iconId: routeIcons[splitSpec(spec).base] ?? tab.iconId ?? 'home' }
      : tab));
    this.patchState(() => ({ ...current, spec, tabs }));
    try { history.replaceState(null, '', specHref(spec)); } catch { /* 无历史环境时忽略 */ }
  }

  mount(): () => void {
    const routeIds = this.routeIds();
    const onNavigate = (event: Event): void => {
      const detail = (event as CustomEvent<{ spec?: string; reuseActiveTab?: boolean }>).detail ?? {};
      if (!detail.spec) return;
      void this.load(detail.spec, { reuseActiveTab: detail.reuseActiveTab === true });
    };
    const onRetarget = (event: Event): void => {
      const detail = (event as CustomEvent<{ spec?: string }>).detail ?? {};
      if (detail.spec) this.retarget(detail.spec);
    };
    const onTabClose = (event: Event): void => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;
      const current = this.snapshot.state;
      const index = current.tabs.findIndex((tab) => tab.id === id);
      const closing = index < 0 ? undefined : current.tabs[index];
      if (closing === undefined || closing.pinned) return;
      const tabs = current.tabs.filter((tab) => tab.id !== id);
      if (!closing.active) {
        this.patchState(() => ({ ...current, tabs }));
        return;
      }
      const next = tabs[Math.min(index, tabs.length - 1)];
      this.patchState((prev) => ({ ...prev, tabs: prev.tabs.filter((tab) => tab.id !== id), spec: next?.viewId ?? 'workbench.home' }));
      void this.load(next?.viewId ?? 'workbench.home');
    };
    const onTabCloseAll = (): void => {
      const current = this.snapshot.state;
      const pinned = current.tabs.filter((tab) => tab.pinned);
      const next = pinned[pinned.length - 1];
      this.patchState(() => ({ ...current, tabs: prevTabs(pinned), spec: next?.viewId ?? 'workbench.home' }));
      void this.load(next?.viewId ?? 'workbench.home');
    };
    const onNavRefresh = (event: Event): void => {
      const detail = (event as CustomEvent<{ sections?: unknown; context?: unknown }>).detail ?? {};
      this.patchState((prev) => ({ ...prev, nav: { sections: detail.sections, context: detail.context } }));
    };
    const openOverlay = async (kind: string, resourceId: string): Promise<void> => {
      try {
        const res = await this.doFetch(`/api/overlay?kind=${encodeURIComponent(kind)}&resourceId=${encodeURIComponent(resourceId)}`);
        if (!res.ok) return;
        const body = await res.json() as { title?: string; data?: unknown };
        this.patchState((prev) => ({ ...prev, overlay: { kind, title: body.title ?? '详情', data: body.data } }));
      } catch { /* 浮层取数失败保持关闭 */ }
    };
    const onOverlayTrigger = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-overlay-kind]') : null;
      if (target === null) return;
      event.preventDefault();
      void openOverlay(target.getAttribute('data-overlay-kind') ?? '', target.getAttribute('data-resource-id') ?? '');
    };
    const onOverlayClose = (): void => this.patchState((prev) => (prev.overlay === null ? prev : { ...prev, overlay: null }));
    const onOverlayKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') this.patchState((prev) => (prev.overlay === null ? prev : { ...prev, overlay: null }));
    };
    const onRouteParams = (event: Event): void => {
      const patch = (event as CustomEvent<{ patch?: Record<string, string> }>).detail?.patch ?? {};
      const current = this.snapshot.state.spec;
      const { base, query } = splitSpec(current);
      const params = new URLSearchParams(query);
      for (const [key, value] of Object.entries(patch)) {
        if (value === '') params.delete(key);
        else params.set(key, value);
      }
      const nextQuery = params.toString();
      const next = nextQuery === '' ? base : `${base}?${nextQuery}`;
      if (next === current) return;
      void this.load(next, { history: 'replace', reuseActiveTab: true });
    };
    const onPopState = (): void => {
      const spec = specFromUrl(new URL(location.href), routeIds);
      if (spec === '' || spec === this.snapshot.state.spec) return;
      void this.load(spec, { history: 'none' });
    };
    const onAnchorClick = (event: MouseEvent): void => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (anchor === null) return;
      const spec = specFromHref(anchor.getAttribute('href') ?? '', routeIds);
      if (spec === null) return;
      event.preventDefault();
      void this.load(spec);
    };
    const onThemeClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-top-action="theme"]') : null;
      if (!target) return;
      event.preventDefault();
      const next = !this.snapshot.dark;
      applyTheme(next);
      this.setDark(next);
    };

    document.addEventListener('kw:navigate', onNavigate);
    document.addEventListener('kw:route-param', onRetarget);
    document.addEventListener('kw:route-params', onRouteParams);
    document.addEventListener('kw:tabs-close', onTabClose);
    document.addEventListener('kw:tabs-close-all', onTabCloseAll);
    document.addEventListener('kw:nav-refresh', onNavRefresh);
    document.addEventListener('click', onOverlayTrigger);
    document.addEventListener('kw:overlay-close', onOverlayClose);
    document.addEventListener('keydown', onOverlayKey);
    document.addEventListener('click', onThemeClick);
    document.addEventListener('click', onAnchorClick);
    window.addEventListener('popstate', onPopState);

    const deepSpec = specFromUrl(new URL(location.href), routeIds);
    if (deepSpec !== '' && deepSpec !== this.snapshot.state.spec) void this.load(deepSpec, { history: 'none' });
    else if (this.snapshot.state.page.mode === 'data' && this.snapshot.state.page.data === undefined) void this.load(this.snapshot.state.spec, { history: 'none' });

    const cleanup = (): void => {
      document.removeEventListener('kw:navigate', onNavigate);
      document.removeEventListener('kw:route-param', onRetarget);
      document.removeEventListener('kw:route-params', onRouteParams);
      document.removeEventListener('kw:tabs-close', onTabClose);
      document.removeEventListener('kw:tabs-close-all', onTabCloseAll);
      document.removeEventListener('kw:nav-refresh', onNavRefresh);
      document.removeEventListener('click', onOverlayTrigger);
      document.removeEventListener('kw:overlay-close', onOverlayClose);
      document.removeEventListener('keydown', onOverlayKey);
      document.removeEventListener('click', onThemeClick);
      document.removeEventListener('click', onAnchorClick);
      window.removeEventListener('popstate', onPopState);
    };
    this.cleanupFns.push(cleanup);
    return cleanup;
  }

  dispose(): void {
    for (const fn of this.cleanupFns.splice(0)) fn();
    this.listeners.clear();
  }

  buildModel(pageNode: unknown, overlayNode: unknown, icon: unknown, contentTracks?: unknown): Record<string, unknown> {
    const { state, dark } = this.snapshot;
    return {
      ...this.payload.model,
      viewportWidth: this.snapshot.viewport.width,
      breakpoint: this.snapshot.viewport.breakpoint,
      ...(contentTracks === undefined ? {} : { contentTracks }),
      tabs: state.tabs.map((tab) => ({ ...tab, href: specHref(tab.viewId) })),
      ...(state.nav === null ? {} : { navSections: state.nav.sections, navContext: state.nav.context }),
      page: pageNode,
      topActions: themeActions(this.payload.model, dark),
      overlayOpen: state.overlay !== null,
      ...(state.overlay === null
        ? { overlay: null }
        : { overlayTitle: state.overlay.title, overlay: overlayNode }),
      icon,
    };
  }

  activePage(): { base: string; dataReady: boolean; data: unknown } {
    const { state } = this.snapshot;
    const { base } = splitSpec(state.spec);
    return { base, dataReady: state.page.mode === 'data' && state.page.data !== undefined && state.page.route === base, data: state.page.data };
  }
}

function prevTabs(tabs: TabView[]): TabView[] {
  return tabs.map((tab) => ({ ...tab }));
}
