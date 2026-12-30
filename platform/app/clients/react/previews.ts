/**
 * 资产页的浏览器侧行为组件：把原先由页面作用域脚本直接改写 DOM 的交互收进 React 组件。
 *
 * 结构（.aw-*）由页面的 `view` 产出，这里只做两件事：
 * 1. 量测画布并按可用宽度/高度等比缩放 iframe（缩放写在自己的节点样式上，不重建结构）；
 * 2. 把工作台的「端/主题」页签选择翻译成导航事件（URL 参数变 → 页面按数据重新渲染）。
 * 总览的区域贴片用 portal 渲染进 `[data-aw-ov-overlay]`，由组件持有节点，不再拼 innerHTML。
 */
import * as React from 'react';
import { createPortal } from 'react-dom';

type DocumentLike = Document;

/** 页内参数变化只向应用声明补丁：URL 拼法与数据重载由应用入口统一负责，页面不自己拼地址。 */
function patchRouteParams(patch: Record<string, string>): void {
  document.dispatchEvent(new CustomEvent('kw:route-params', { detail: { patch } }));
}

function pick(node: ParentNode | null | undefined, selector: string): HTMLElement | null {
  return node === null || node === undefined ? null : (node.querySelector(selector) as HTMLElement | null);
}

function pickAll(node: ParentNode | null | undefined, selector: string): HTMLElement[] {
  return node === null || node === undefined ? [] : Array.from(node.querySelectorAll(selector)) as HTMLElement[];
}

function iframeDocument(iframe: HTMLIFrameElement | null): DocumentLike | null {
  if (iframe === null) return null;
  try {
    return iframe.contentDocument;
  } catch {
    return null;
  }
}

/** 组件样例页有固定最小高度：裁掉内容以下的空白；带浮层的故事保留完整画布，避免截断弹层。 */
function effectiveHeight(iframe: HTMLIFrameElement | null, fallback: number): number {
  const doc = iframeDocument(iframe);
  if (doc === null || doc.documentElement === null) return fallback;
  const demo = pick(doc, '.demo-page');
  if (demo === null || pick(demo, '.dialog, .menu-panel, .popover, [role="dialog"]') !== null) return fallback;
  let bottom = 0;
  for (const child of Array.from(demo.children)) {
    const rect = child.getBoundingClientRect();
    if (rect.bottom > bottom) bottom = rect.bottom;
  }
  return bottom > 0 ? Math.min(fallback, Math.ceil(bottom + 24)) : fallback;
}

/** 工作台画布：等比缩放 + 放大/还原 + 刷新预览 + 端/主题页签转导航。 */
export function AssetWorkbenchHost(): React.ReactElement | null {
  const rootRef = React.useRef<HTMLElement | null>(null);
  const [zoomed, setZoomed] = React.useState(false);

  const layout = React.useCallback((): void => {
    const root = rootRef.current;
    if (root === null || !root.isConnected) return;
    const stage = pick(root, '[data-aw-stage]');
    if (stage === null) return;
    const frames = pickAll(stage, '.aw-frame');
    if (frames.length === 0) return;
    const cs = window.getComputedStyle(stage);
    const availW = stage.clientWidth - (parseFloat(cs.paddingLeft || '0') || 0) - (parseFloat(cs.paddingRight || '0') || 0);
    if (availW <= 0) return;
    const gap = parseFloat(cs.columnGap || cs.gap || '16') || 16;
    const isZoomed = root.classList.contains('is-zoomed');
    const multi = frames.length > 1 && !isZoomed;
    const stack = multi && availW < 640;
    stage.classList.toggle('is-stack', stack);
    let totalW = 0;
    for (const frame of frames) {
      const viewport = pick(frame, '.aw-viewport');
      if (viewport !== null) totalW += Number(viewport.dataset['awW'] ?? 0);
    }
    for (const frame of frames) {
      const viewport = pick(frame, '.aw-viewport');
      const iframe = pick(viewport, 'iframe') as HTMLIFrameElement | null;
      if (viewport === null || iframe === null) continue;
      const w = Number(viewport.dataset['awW'] ?? iframe.getAttribute('width') ?? 0);
      const h = Number(viewport.dataset['awH'] ?? iframe.getAttribute('height') ?? 0);
      if (w <= 0 || h <= 0) continue;
      let scale: number;
      if (isZoomed) scale = Math.min(1, 1200 / w, 900 / h);
      else if (stack) scale = Math.min((availW - 4) / w, 760 / h, 1);
      else if (multi) scale = Math.min((availW - gap * (frames.length - 1)) / totalW, 1);
      else scale = Math.min((availW - 4) / w, 760 / h, 1);
      viewport.style.width = `${Math.max(1, Math.round(w * scale))}px`;
      viewport.style.height = `${Math.max(1, Math.round(effectiveHeight(iframe, h) * scale))}px`;
      iframe.style.transform = `scale(${scale})`;
      if (iframe.dataset['awLoadBound'] !== '1') {
        iframe.dataset['awLoadBound'] = '1';
        iframe.addEventListener('load', () => layout());
      }
    }
  }, []);

  React.useEffect(() => {
    const root = document.querySelector('[data-aw-root]') as HTMLElement | null;
    rootRef.current = root;
    if (root === null) return;
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => { window.requestAnimationFrame(layout); });
      for (const stage of pickAll(root, '[data-aw-stage]')) observer.observe(stage);
    }
    const onResize = (): void => layout();
    window.addEventListener('resize', onResize);
    const onTabsChange = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail ?? {};
      if (detail.value === undefined) return;
      if (detail.key === 'aw-end-mode') {
        patchRouteParams({ ends: detail.value });
        return;
      }
      if (detail.key === 'aw-theme') {
        patchRouteParams({ theme: detail.value });
      }
    };
    const filter = pick(root, '[data-aw-filter]') as HTMLInputElement | null;
    const filterState = pick(root, '[data-aw-filter-state]');
    const applyFilter = (): void => {
      const keyword = (filter?.value ?? '').trim().toLowerCase();
      let shown = 0;
      for (const item of pickAll(root, '[data-aw-filter-item]')) {
        const haystack = (item.getAttribute('data-search') ?? item.textContent ?? '').toLowerCase();
        const hit = keyword === '' || haystack.includes(keyword);
        item.hidden = !hit;
        if (hit) shown += 1;
      }
      if (filterState !== null) {
        filterState.textContent = keyword === '' ? '显示全部' : `匹配 ${shown} 项`;
      }
    };
    const onFilterInput = (): void => applyFilter();
    if (filter !== null) filter.addEventListener('input', onFilterInput);
    applyFilter();
    const onRefresh = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target === null || target.closest('[data-aw-refresh]') === null) return;
      event.preventDefault();
      // 刷新预览：只重载画布里的 iframe，不重建结构。
      for (const iframe of pickAll(root, '.aw-viewport iframe') as HTMLIFrameElement[]) {
        const src = iframe.getAttribute('src');
        if (src !== null) iframe.setAttribute('src', src);
      }
    };
    document.addEventListener('kw:tabs-change', onTabsChange);
    root.addEventListener('click', onRefresh);
    layout();
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('kw:tabs-change', onTabsChange);
      root.removeEventListener('click', onRefresh);
      if (filter !== null) filter.removeEventListener('input', onFilterInput);
    };
  }, [layout]);

  // 放大/还原：类名挂在工作台根节点上，按钮文案与 aria 由组件状态驱动。
  React.useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    root.classList.toggle('is-zoomed', zoomed);
    const button = pick(root, '[data-aw-zoom]');
    if (button !== null) {
      button.setAttribute('aria-pressed', String(zoomed));
      button.textContent = zoomed ? '还原画布' : '放大画布';
    }
    layout();
  }, [zoomed, layout]);

  React.useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const onClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-aw-zoom]') : null;
      if (target === null) return;
      event.preventDefault();
      setZoomed((value) => !value);
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, []);

  return null;
}

interface OverviewRegion {
  id: string;
  label: string;
  count: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface OverviewAtlas {
  item?: string;
  regions?: Array<{ id: string; label: string; count: number }>;
}

/** 总览画布：等比缩放 + 区域贴片（portal 渲染，组件持有节点）。 */
export function AssetOverviewHost(): React.ReactElement | null {
  const [overlayTarget, setOverlayTarget] = React.useState<HTMLElement | null>(null);
  const [regions, setRegions] = React.useState<readonly OverviewRegion[]>([]);
  const rootRef = React.useRef<HTMLElement | null>(null);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const scaleRef = React.useRef(1);
  const layerRef = React.useRef('whole');
  const metaRef = React.useRef<OverviewAtlas>({});

  const draw = React.useCallback((): void => {
    const root = rootRef.current;
    const iframe = iframeRef.current;
    if (root === null || iframe === null) return;
    const doc = iframeDocument(iframe);
    if (doc === null || doc.readyState !== 'complete' || doc.documentElement === null) return;
    const layer = layerRef.current;
    if (layer !== 'slot' && layer !== 'shell') { setRegions([]); return; }
    const scale = scaleRef.current;
    const win = doc.defaultView;
    if (win === null) return;
    const meta = metaRef.current.regions ?? [];
    const metaById = new Map(meta.map((item) => [item.id, item]));

    const rectOf = (node: Element): { x: number; y: number; w: number; h: number } | null => {
      if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return null;
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return null;
      const rect = node.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || rect.right <= 1 || rect.bottom <= 1) return null;
      return { x: rect.left * scale, y: rect.top * scale, w: rect.width * scale, h: rect.height * scale };
    };

    const content = pick(doc, '[data-region="content"]');
    const probe = content === null ? null : rectOf(content);
    // 应用骨架由 iframe 内脚本异步装配；只看到空文档时先不画，避免贴片落在空画布上。
    if (probe === null || probe.w < 60 || probe.h < 40) return;
    const list: OverviewRegion[] = [];
    for (const node of pickAll(doc, '[data-region]')) {
      const id = node.getAttribute('data-region') ?? '';
      if (id === '') continue;
      const rect = rectOf(node);
      if (rect === null) continue;
      const info = metaById.get(id);
      list.push({ id, label: info?.label ?? id, count: info?.count ?? 0, ...rect });
    }
    setRegions(list);
  }, []);

  const layoutFrame = React.useCallback((): void => {
    const root = rootRef.current;
    const iframe = iframeRef.current;
    if (root === null || iframe === null) return;
    const canvas = pick(root, '[data-aw-ov-canvas]');
    const viewport = pick(root, '[data-aw-ov-viewport]');
    if (canvas === null || viewport === null) return;
    const cs = window.getComputedStyle(canvas);
    const availW = canvas.clientWidth - (parseFloat(cs.paddingLeft || '0') || 0) - (parseFloat(cs.paddingRight || '0') || 0);
    const availH = canvas.clientHeight - (parseFloat(cs.paddingTop || '0') || 0) - (parseFloat(cs.paddingBottom || '0') || 0);
    if (availW <= 0 || availH <= 0) return;
    const w = Number(iframe.getAttribute('data-aw-w') ?? 1440);
    const h = Number(iframe.getAttribute('data-aw-h') ?? 900);
    const endId = iframe.getAttribute('data-aw-end') || 'desktop';
    const scale = endId === 'desktop' ? 1 : Math.min(availW / w, availH / h, 1);
    const vpW = endId === 'desktop' ? availW : w * scale;
    const vpH = endId === 'desktop' ? availH : h * scale;
    viewport.style.width = `${Math.max(1, Math.round(vpW))}px`;
    viewport.style.height = `${Math.max(1, Math.round(vpH))}px`;
    iframe.style.width = `${endId === 'desktop' ? Math.round(availW) : w}px`;
    iframe.style.height = `${endId === 'desktop' ? Math.round(availH) : h}px`;
    iframe.style.transform = endId === 'desktop' ? 'none' : `scale(${scale})`;
    scaleRef.current = scale;
    draw();
  }, [draw]);

  React.useEffect(() => {
    const root = document.querySelector('[data-aw-ov-root]') as HTMLElement | null;
    rootRef.current = root;
    if (root === null) return;
    iframeRef.current = pick(root, '[data-aw-ov-iframe]') as HTMLIFrameElement | null;
    layerRef.current = root.getAttribute('data-aw-ov-layer') ?? 'whole';
    const dataEl = pick(root, '[data-aw-ov-data]');
    try {
      metaRef.current = dataEl === null ? {} : JSON.parse(dataEl.textContent ?? '{}') as OverviewAtlas;
    } catch {
      metaRef.current = {};
    }
    setOverlayTarget(pick(root, '[data-aw-ov-overlay]'));

    const iframe = iframeRef.current;
    const onLoad = (): void => { layoutFrame(); };
    if (iframe !== null) iframe.addEventListener('load', onLoad);
    let observer: ResizeObserver | null = null;
    const canvas = pick(root, '[data-aw-ov-canvas]');
    if (typeof ResizeObserver === 'function' && canvas !== null) {
      observer = new ResizeObserver(() => { window.requestAnimationFrame(layoutFrame); });
      observer.observe(canvas);
    }
    const fitRoot = (): void => {
      const container = root.closest('[data-region="content"]') ?? root.parentElement;
      if (container === null) return;
      const cr = container.getBoundingClientRect();
      const rr = root.getBoundingClientRect();
      const top = rr.top - cr.top + container.scrollTop;
      const page = root.closest('#page');
      const padBottom = page === null ? 0 : (parseFloat(window.getComputedStyle(page).paddingBottom) || 0);
      const avail = Math.max(360, container.clientHeight - top - padBottom - 2);
      root.style.height = `${Math.round(avail)}px`;
      layoutFrame();
    };
    const onWindowResize = (): void => fitRoot();
    window.addEventListener('resize', onWindowResize);
    fitRoot();
    // iframe 内文档可能晚于脚本就绪：轮询到文档完备再画贴片。
    let tries = 0;
    const timer = window.setInterval(() => {
      if (!root.isConnected || tries > 12) { window.clearInterval(timer); return; }
      tries += 1;
      layoutFrame();
    }, 200);
    layoutFrame();
    return () => {
      if (iframe !== null) iframe.removeEventListener('load', onLoad);
      observer?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.clearInterval(timer);
    };
  }, [layoutFrame]);

  React.useEffect(() => {
    let visibleRows = (() => {
      const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-aw-ov-root] [data-aw-ov-row]'));
      const shown = rows.filter((el) => !el.hidden).length;
      return Math.max(1, shown || 1);
    })();

    const applyRows = (next: number): void => {
      visibleRows = Math.min(3, Math.max(1, next));
      document.querySelectorAll<HTMLElement>('[data-aw-ov-root] [data-aw-ov-row]').forEach((row) => {
        const idx = Number(row.getAttribute('data-aw-ov-row') ?? 0);
        row.hidden = idx >= visibleRows;
      });
    };

    const onToggleRow = (event: Event): void => {
      const row = (event as CustomEvent<{ row?: number }>).detail?.row ?? 0;
      const targetDepth = row + 2;
      applyRows(visibleRows >= targetDepth ? row + 1 : targetDepth);
    };
    const onToggleAll = (): void => applyRows(visibleRows === 1 ? 2 : 1);

    // 页面经 /api/data 重渲染后按当前展开深度与 URL 深链参数恢复行显隐。
    const domObs = new MutationObserver(() => {
      const params = new URLSearchParams(window.location.search);
      const depth = params.get('item') ? 3 : (params.get('facet') || params.get('layer')) ? Math.max(2, visibleRows) : visibleRows;
      applyRows(depth);
    });
    domObs.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('kw:ov-toggle-row', onToggleRow);
    document.addEventListener('kw:ov-toggle-all', onToggleAll);

    const navigateOverview = (key: string, value: string): void => {
      if (key === 'facet') {
        patchRouteParams({ view: 'overview', facet: value, item: '', layer: '', theme: '' });
        return;
      }
      if (key === 'item') {
        patchRouteParams({ view: 'overview', item: value });
        return;
      }
      if (key === 'shell') {
        patchRouteParams({ view: 'overview', shell: value, item: '', theme: '' });
        return;
      }
      patchRouteParams({ view: 'overview', end: value });
    };
    const onTabsChange = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail ?? {};
      const map: Record<string, string> = { 'ov-shell': 'shell', 'ov-facet': 'facet', 'ov-item': 'item', 'ov-end': 'end' };
      const key = detail.key === undefined ? undefined : map[detail.key];
      if (key === undefined || detail.value === undefined) return;
      if (key === 'shell') applyRows(2);
      else if (key === 'facet') applyRows(3);
      else if (key === 'item' && visibleRows < 3) applyRows(3);
      navigateOverview(key, detail.value);
    };
    const onCascadeChange = (event: Event): void => {
      const detail = (event as CustomEvent<{ level?: number; value?: string }>).detail ?? {};
      const keys = ['shell', 'facet', 'item'];
      const key = detail.level === undefined ? undefined : keys[detail.level];
      if (key === undefined || detail.value === undefined) return;
      navigateOverview(key, detail.value);
    };
    document.addEventListener('kw:tabs-change', onTabsChange);
    document.addEventListener('kw:cascade-change', onCascadeChange);

    const onRegion = (event: Event): void => {
      const value = (event as CustomEvent<{ region?: string }>).detail?.region;
      if (value === undefined) return;
      patchRouteParams({ view: 'overview', region: value });
    };
    const onClear = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-ov-region-clear]') : null;
      if (target === null) return;
      event.preventDefault();
      onRegion(new CustomEvent('kw:ov-region', { detail: { region: '' } }));
    };
    document.addEventListener('kw:ov-region', onRegion);
    document.addEventListener('click', onClear);

    const onSelect = (): void => {
      // 选中态只认页面数据（区域来自参数）；这里只重画贴片，不维护第二份状态。
      draw();
    };
    document.addEventListener('kw:ov-region', onSelect);
    return () => {
      domObs.disconnect();
      document.removeEventListener('kw:ov-toggle-row', onToggleRow);
      document.removeEventListener('kw:ov-toggle-all', onToggleAll);
      document.removeEventListener('kw:tabs-change', onTabsChange);
      document.removeEventListener('kw:cascade-change', onCascadeChange);
      document.removeEventListener('kw:ov-region', onRegion);
      document.removeEventListener('click', onClear);
      document.removeEventListener('kw:ov-region', onSelect);
    };
  }, [draw]);

  const selectedRegion = rootRef.current?.getAttribute('data-aw-ov-region') ?? '';
  if (overlayTarget === null || regions.length === 0) return null;
  const pins = regions.map((region) => {
    if (layerRef.current === 'slot') {
      if (region.count === 0) return null;
      return React.createElement('button', {
        key: region.id, type: 'button', className: 'aw-ov-region-hot',
        'data-ov-hot-region': region.id,
        'aria-pressed': rootRef.current?.getAttribute('data-aw-ov-region') === region.id ? 'true' : 'false',
        'aria-label': `${region.label}，${region.count} 个槽位`,
        style: { left: `${Math.round(region.x)}px`, top: `${Math.round(region.y)}px`, width: `${Math.round(region.w)}px`, height: `${Math.round(region.h)}px` },
        onClick: () => document.dispatchEvent(new CustomEvent('kw:ov-region', { detail: { region: region.id } })),
      }, React.createElement('span', { className: 'aw-ov-region-tag' },
        React.createElement('b', null, region.label),
        React.createElement('em', null, String(region.count))));
    }
    const detail = `${Math.round(region.w / scaleRef.current)} x ${Math.round(region.h / scaleRef.current)}`;
    return React.createElement('div', {
      key: region.id, className: 'aw-ov-pin aw-ov-pin--region',
      style: { left: `${Math.round(region.x)}px`, top: `${Math.round(region.y)}px`, width: `${Math.round(region.w)}px`, height: `${Math.round(region.h)}px` },
    }, React.createElement('span', null, region.label, React.createElement('em', null, detail)));
  });
  return createPortal(React.createElement(React.Fragment, null, pins), overlayTarget) as unknown as React.ReactElement;
}
