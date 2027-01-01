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
  selectedRegion?: string;
  regions?: Array<{ id: string; label: string; count: number }>;
  tones?: Record<string, number>;
  slots?: Array<{ id: string; label?: string; regionId: string; state: string; anchorSelector: string }>;
}

type OverviewSlotBox = { id: string; label: string; regionId: string; index: number; degraded: boolean; x: number; y: number; w: number; h: number };

/** 总览画布：桌面 1:1 / 设备画板缩放 + 骨架区域贴片（portal 渲染，组件持有节点）。 */
export function AssetOverviewHost(): React.ReactElement | null {
  const [overlayTarget, setOverlayTarget] = React.useState<HTMLElement | null>(null);
  const [regions, setRegions] = React.useState<readonly OverviewRegion[]>([]);
  const [selectedRegionUi, setSelectedRegionUi] = React.useState('');
  const [inspUi, setInspUi] = React.useState<'region' | 'slot'>('region');
  const [slotBoxes, setSlotBoxes] = React.useState<OverviewSlotBox[]>([]);
  const [hoveredSlotId, setHoveredSlotId] = React.useState<string | null>(null);
  const [labelWires, setLabelWires] = React.useState<Array<{ id: string; x1: number; y1: number; x2: number; y2: number }>>([]);
  const rootRef = React.useRef<HTMLElement | null>(null);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const scaleRef = React.useRef(1);
  const layerRef = React.useRef('whole');
  const metaRef = React.useRef<OverviewAtlas>({});
  const sigRef = React.useRef('');
  const toneStyleOf = (regionId: string): React.CSSProperties | undefined => {
    const tone = metaRef.current.tones?.[regionId];
    return tone === undefined ? undefined : { '--ov-tone': `var(--kw-ov-tone-${tone})` } as React.CSSProperties;
  };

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

  // 每次提交后同步 DOM 声明到 ref：URL 局部重渲染替换属性或节点时，骨架层、区域元数据与选中态都能即时跟随。
  React.useEffect(() => {
    const root = document.querySelector('[data-aw-ov-root]') as HTMLElement | null;
    const iframe = root === null ? null : pick(root, '[data-aw-ov-iframe]') as HTMLIFrameElement | null;
    const dataText = root === null ? '' : (pick(root, '[data-aw-ov-data]')?.textContent ?? '');
    const sig = [
      root?.getAttribute('data-aw-ov-layer') ?? '',
      root?.getAttribute('data-aw-ov-shell') ?? '',
      root?.getAttribute('data-aw-ov-region') ?? '',
      root?.getAttribute('data-aw-ov-insp') ?? '',
      root?.getAttribute('data-aw-ov-top') ?? '',
      root?.getAttribute('data-aw-ov-end') ?? '',
      iframe?.getAttribute('src') ?? '',
      String(iframe?.clientHeight ?? 0),
      dataText,
    ].join('|');
    if (sig === sigRef.current) return;
    const prevIframe = iframeRef.current;
    rootRef.current = root;
    iframeRef.current = iframe;
    layerRef.current = root?.getAttribute('data-aw-ov-layer') ?? 'whole';
    const nextRegion = root?.getAttribute('data-aw-ov-region') ?? '';
    setSelectedRegionUi(nextRegion);
    setInspUi(root?.getAttribute('data-aw-ov-insp') === 'slot' ? 'slot' : 'region');
    try {
      metaRef.current = dataText === '' ? {} : JSON.parse(dataText) as OverviewAtlas;
    } catch {
      metaRef.current = {};
    }
    const overlay = root === null ? null : pick(root, '[data-aw-ov-overlay]');
    setOverlayTarget(overlay);
    if (iframe !== prevIframe && prevIframe !== null && iframe !== null) {
      // 新 iframe 由下方 ResizeObserver/轮询接管；立即尝试重算一次。
    }
    sigRef.current = sig;
    layoutFrame();
    window.requestAnimationFrame(() => layoutFrame());
  });

  React.useEffect(() => {
    const root = rootRef.current;
    const iframe = iframeRef.current;
    const onLoad = (): void => layoutFrame();
    if (iframe !== null) iframe.addEventListener('load', onLoad);
    document.addEventListener('load', onLoad, true);

    const fitRoot = (): void => {
      const currentRoot = rootRef.current ?? (document.querySelector('[data-aw-ov-root]') as HTMLElement | null);
      if (currentRoot === null || !currentRoot.isConnected) return;
      const container = currentRoot.closest('[data-region="content"]') ?? currentRoot.parentElement;
      if (container === null) return;
      const cr = container.getBoundingClientRect();
      const rr = currentRoot.getBoundingClientRect();
      const top = rr.top - cr.top + container.scrollTop;
      const page = currentRoot.closest('#page');
      const padBottom = page === null ? 0 : (parseFloat(window.getComputedStyle(page).paddingBottom) || 0);
      const avail = Math.max(360, container.clientHeight - top - padBottom - 2);
      currentRoot.style.height = `${Math.round(avail)}px`;
      layoutFrame();
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => {
        window.requestAnimationFrame(() => { fitRoot(); });
      });
      const canvas = root === null ? null : pick(root, '[data-aw-ov-canvas]');
      if (canvas !== null) observer.observe(canvas);
      const controls = root === null ? null : pick(root, '[data-aw-ov-controls]');
      if (controls !== null) observer.observe(controls);
    }
    const onWindowResize = (): void => fitRoot();
    window.addEventListener('resize', onWindowResize);
    fitRoot();

    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      fitRoot();
      if (tries > 20) window.clearInterval(timer);
    }, 250);

    return () => {
      if (iframe !== null) iframe.removeEventListener('load', onLoad);
      document.removeEventListener('load', onLoad, true);
      observer?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.clearInterval(timer);
    };
  }, [layoutFrame]);

  React.useEffect(() => {
    // 点当前一级胶囊：只折叠/展开它自己的子项行，不触发路由请求。
    const onToggleSub = (): void => {
      const subRow = document.querySelector<HTMLElement>('[data-aw-ov-root] [data-ov-sub-row]');
      if (subRow !== null) subRow.hidden = !subRow.hidden;
    };

    const navigateOverview = (key: string, value: string): void => {
      const subRow = document.querySelector<HTMLElement>('[data-aw-ov-root] [data-ov-sub-row]');
      if (key === 'ov-top') {
        if (subRow !== null) subRow.hidden = false;
        patchRouteParams({ view: 'overview', facet: value, item: '', layer: '', region: '', insp: '' });
        return;
      }
      if (key === 'ov-insp') {
        patchRouteParams({ view: 'overview', insp: value === 'region' ? '' : value, region: '' });
        return;
      }
      if (key === 'ov-shell') {
        patchRouteParams({ view: 'overview', shell: value, item: '', region: '' });
        return;
      }
      if (key === 'ov-instance') {
        patchRouteParams({ view: 'overview', instance: value, case: '', shell: '', region: '', insp: '' });
        return;
      }
      if (key === 'ov-case') {
        patchRouteParams({ view: 'overview', case: value });
        return;
      }
      if (key === 'ov-theme') {
        patchRouteParams({ view: 'overview', theme: value });
        return;
      }
      if (key === 'ov-theme-family') {
        patchRouteParams({ view: 'overview', themeFamily: value });
        return;
      }
      if (key === 'ov-region') {
        patchRouteParams({ view: 'overview', region: value === '__all' ? '' : value, insp: '' });
        return;
      }
      if (key === 'ov-dim-slot') {
        patchRouteParams({ view: 'overview', facet: 'slot', item: value === '__all' ? '' : value, region: '' });
        return;
      }
      if (key === 'ov-dim-interaction') {
        patchRouteParams({ view: 'overview', facet: 'component', item: value === '__all' ? '' : value, region: '' });
        return;
      }
      if (key === 'ov-item') {
        patchRouteParams({ view: 'overview', item: value === '__all' ? '' : value });
        return;
      }
      if (key === 'ov-end') {
        patchRouteParams({ view: 'overview', end: value });
      }
    };

    const onTabsChange = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail ?? {};
      if (detail.key === undefined || detail.value === undefined) return;
      if (!['ov-top', 'ov-shell', 'ov-item', 'ov-theme', 'ov-theme-family', 'ov-region', 'ov-dim-slot', 'ov-dim-interaction', 'ov-end', 'ov-insp', 'ov-instance', 'ov-case'].includes(detail.key)) return;
      navigateOverview(detail.key, detail.value);
    };

    const onRegion = (event: Event): void => {
      const value = (event as CustomEvent<{ region?: string }>).detail?.region;
      if (value === undefined) return;
      patchRouteParams({ view: 'overview', region: value, insp: '' });
    };

    const onClick = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target === null) return;
      const clearBtn = target.closest('[data-ov-region-clear]');
      if (clearBtn !== null) {
        event.preventDefault();
        patchRouteParams({ view: 'overview', region: '' });
        return;
      }
      const pickBtn = target.closest('[data-ov-pick-region]');
      if (pickBtn !== null) {
        event.preventDefault();
        const id = pickBtn.getAttribute('data-ov-pick-region') ?? '';
        const current = rootRef.current?.getAttribute('data-aw-ov-region') ?? '';
        patchRouteParams({ view: 'overview', region: current === id ? '' : id });
      }
    };

    const onOpenLibrary = (): void => {
      // 进入模板库是新的一屏：清空总览的坐标/筛选参数，避免把上一屏的主题族或外壳误当作模板库筛选条件。
      patchRouteParams({
        view: 'library', facet: '', layer: '', shell: '', themeFamily: '', theme: '',
        end: '', region: '', insp: '', item: '', instance: '', case: '', page: '',
      });
    };

    document.addEventListener('kw:ov-toggle-sub', onToggleSub);
    document.addEventListener('kw:ov-open-library', onOpenLibrary);
    const onDimFilter = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: string; query?: string }>).detail ?? {};
      if (detail.key === undefined || detail.query === undefined) return;
      const dim = document.querySelector<HTMLElement>(`[data-ov-dim="${detail.key}"]`);
      if (dim === null) return;
      const query = detail.query.trim().toLowerCase();
      for (const option of dim.querySelectorAll<HTMLElement>('.select__option')) {
        option.hidden = query !== '' && !(option.textContent ?? '').toLowerCase().includes(query);
      }
    };

    document.addEventListener('kw:tabs-change', onTabsChange);
    document.addEventListener('kw:ov-filter', onDimFilter);
    document.addEventListener('kw:ov-region', onRegion);
    document.addEventListener('click', onClick);

    return () => {
      document.removeEventListener('kw:ov-toggle-sub', onToggleSub);
      document.removeEventListener('kw:ov-open-library', onOpenLibrary);
      document.removeEventListener('kw:tabs-change', onTabsChange);
      document.removeEventListener('kw:ov-filter', onDimFilter);
      document.removeEventListener('kw:ov-region', onRegion);
      document.removeEventListener('click', onClick);
    };
  }, []);

  React.useEffect(() => {
    if (inspUi === 'region' && selectedRegionUi === '') { setSlotBoxes([]); setHoveredSlotId(null); return; }
    let alive = true;
    const measure = (): void => {
      if (!alive) return;
      const iframe = iframeRef.current;
      const doc = iframe === null ? null : iframeDocument(iframe);
      const box = overlayTarget?.getBoundingClientRect();
      if (doc === null || box === null || box === undefined || box.width < 10) { setSlotBoxes([]); return; }
      const scale = scaleRef.current || 1;
      const win = doc.defaultView;
      const all = inspUi === 'slot'
        ? (metaRef.current.slots ?? [])
        : (metaRef.current.slots ?? []).filter((slot) => slot.regionId === selectedRegionUi);
      const next = all.map((slot, idx) => {
        if (slot.state === 'unsupported') return null;
        let inner: { x: number; y: number; w: number; h: number } | null = null;
        for (const sel of slot.anchorSelector === '' ? [] : [slot.anchorSelector]) {
          const el = doc.querySelector(sel);
          if (el === null) continue;
          const st = win?.getComputedStyle(el);
          if (st?.display === 'none' || st?.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2 || r.right <= 1 || r.bottom <= 1) continue;
          let bottom = r.bottom;
          // 容器尾部若含大段无子元素的空白（如撑满侧栏高度的导航容器），收到最后一个可见子元素底部，避免框叠住底部槽位
          const kids = Array.from(el.children).filter((kid) => {
            const ks = win?.getComputedStyle(kid);
            return ks?.display !== 'none' && kid.getBoundingClientRect().height > 2;
          });
          if (kids.length > 0) {
            const lastBottom = Math.max(...kids.map((kid) => kid.getBoundingClientRect().bottom));
            if (bottom - lastBottom > 48) bottom = lastBottom + 4;
          }
          inner = { x: r.left, y: r.top, w: r.width, h: bottom - r.top };
          break;
        }
        if (inner === null) return null;
        return { id: slot.id, label: slot.label ?? slot.id, regionId: slot.regionId, index: idx + 1, degraded: slot.state === 'degraded', x: inner.x * scale, y: inner.y * scale, w: inner.w * scale, h: inner.h * scale };
      }).filter((item): item is OverviewSlotBox => item !== null);
      if (inspUi === 'region') {
        for (let i = 0; i < next.length; i++) {
          const a = next[i];
          if (a === null || a === undefined) continue;
          for (let j = 0; j < next.length; j++) {
            if (i === j) continue;
            const b = next[j];
            if (b === null || b === undefined) continue;
            if (a.y < b.y - 4 && a.y + a.h > b.y - 4) a.h = Math.max(16, b.y - 6 - a.y);
          }
        }
      }
      setSlotBoxes((prev) => (prev.length === next.length && next.every((n, i) => {
        const p = prev[i];
        return p !== undefined && p.id === n.id && Math.abs(p.x - n.x) < 0.5 && Math.abs(p.y - n.y) < 0.5 && Math.abs(p.w - n.w) < 0.5 && Math.abs(p.h - n.h) < 0.5;
      }) ? prev : next));
    };
    measure();
    const t1 = window.setTimeout(measure, 200);
    const t2 = window.setTimeout(measure, 600);
    window.addEventListener('resize', measure);
    return () => { alive = false; window.clearTimeout(t1); window.clearTimeout(t2); window.removeEventListener('resize', measure); };
  }, [selectedRegionUi, inspUi, regions.length, overlayTarget]);

  React.useEffect(() => {
    document.querySelectorAll('[data-ov-slot-item]').forEach((el) => {
      el.classList.toggle('is-hover', hoveredSlotId !== null && el.getAttribute('data-ov-slot-item') === hoveredSlotId);
    });
  }, [hoveredSlotId, slotBoxes]);

  React.useEffect(() => {
    if (slotBoxes.length === 0 || (inspUi === 'region' && selectedRegionUi === '')) { setLabelWires([]); return; }
    let raf = 0;
    let alive = true;
    const measure = (): void => {
      if (!alive) return;
      if (!document.hidden) {
        const next: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];
        const targets = inspUi === 'slot'
          ? slotBoxes.filter((item) => item.id === hoveredSlotId)
          : slotBoxes;
        for (const item of targets) {
          const badge = document.querySelector(`[data-ov-slot-box="${CSS.escape(item.id)}"] .aw-ov-slot-badge`);
          const num = document.querySelector(`[data-ov-slot-item="${CSS.escape(item.id)}"] .aw-ov-slot-num`);
          if (badge === null || num === null) continue;
          const br = badge.getBoundingClientRect();
          const nr = num.getBoundingClientRect();
          if (br.width < 2 || nr.width < 2) continue;
          const numLeft = (nr.left + nr.width / 2) < (br.left + br.width / 2);
          const x1 = numLeft ? br.left : br.right;
          const x2 = numLeft ? nr.right : nr.left;
          next.push({ id: item.id, x1, y1: br.top + br.height / 2, x2, y2: nr.top + nr.height / 2 });
        }
        setLabelWires((prev) => (prev.length === next.length && next.every((n, i) => {
          const p = prev[i];
          return p !== undefined && p.id === n.id && Math.abs(p.x1 - n.x1) < 0.5 && Math.abs(p.y1 - n.y1) < 0.5 && Math.abs(p.x2 - n.x2) < 0.5 && Math.abs(p.y2 - n.y2) < 0.5;
        }) ? prev : next));
      }
      raf = window.requestAnimationFrame(measure);
    };
    raf = window.requestAnimationFrame(measure);
    return () => { alive = false; window.cancelAnimationFrame(raf); };
  }, [selectedRegionUi, inspUi, slotBoxes, hoveredSlotId]);

  React.useEffect(() => {
    const onOver = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      const card = target?.closest('[data-ov-slot-item]');
      if (card !== null && card !== undefined) setHoveredSlotId(card.getAttribute('data-ov-slot-item'));
    };
    const onOut = (event: Event): void => {
      const e = event as PointerEvent;
      const target = e.target instanceof Element ? e.target : null;
      const card = target?.closest('[data-ov-slot-item]');
      if (card !== null && card !== undefined) {
        const next = e.relatedTarget instanceof Node ? card.contains(e.relatedTarget) : false;
        if (!next) setHoveredSlotId(null);
      }
    };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    return () => { document.removeEventListener('pointerover', onOver); document.removeEventListener('pointerout', onOut); };
  }, []);

  const layer = layerRef.current;
  const hoveredBox = hoveredSlotId === null ? undefined : slotBoxes.find((item) => item.id === hoveredSlotId);
  const focusRegion = inspUi === 'slot' ? (hoveredBox?.regionId ?? '') : selectedRegionUi;
  const pins = (overlayTarget !== null && regions.length > 0 && (layer === 'slot' || layer === 'shell')) ? (() => {
  return regions.map((region) => {
    if (layer === 'slot' && region.count === 0) return null;
    const cls = focusRegion === ''
      ? 'aw-ov-region-hot'
      : (region.id === focusRegion ? 'aw-ov-region-hot is-region-focus' : 'aw-ov-region-hot is-region-dim');
    return React.createElement('button', {
      key: region.id, type: 'button', className: cls,
      'data-ov-hot-region': region.id,
      'aria-pressed': selectedRegionUi === region.id ? 'true' : 'false',
      'aria-label': `${region.label}，${region.count} 个槽位`,
      title: `${region.label} · ${region.count} 个槽位`,
      style: { left: `${Math.round(region.x)}px`, top: `${Math.round(region.y)}px`, width: `${Math.round(region.w)}px`, height: `${Math.round(region.h)}px`, ...toneStyleOf(region.id) },
      onClick: () => document.dispatchEvent(new CustomEvent('kw:ov-region', { detail: { region: selectedRegionUi === region.id ? '' : region.id } })),
    }, React.createElement('span', { className: 'aw-ov-region-tag' },
      React.createElement('b', null, region.label),
      React.createElement('em', null, String(region.count))));
  });
  })() : [];

  const nodes: React.ReactNode[] = [];
  if (overlayTarget !== null && pins.length > 0) {
    nodes.push(createPortal(React.createElement(React.Fragment, null, pins), overlayTarget));
  }
  if (overlayTarget !== null && slotBoxes.length > 0) {
    const focused = hoveredSlotId !== null;
    const visibleBoxes = inspUi === 'slot' ? slotBoxes.filter((item) => item.id === hoveredSlotId) : slotBoxes;
    const boxes = visibleBoxes.map((item) => {
      const cls = focused
        ? (item.id === hoveredSlotId ? 'aw-ov-slot-box is-focus' : 'aw-ov-slot-box is-dim')
        : (item.degraded ? 'aw-ov-slot-box is-degraded' : 'aw-ov-slot-box');
      return React.createElement('div', {
        key: item.id,
        className: cls,
        'data-ov-slot-box': item.id,
        style: { left: `${Math.round(item.x)}px`, top: `${Math.round(item.y)}px`, width: `${Math.round(item.w)}px`, height: `${Math.round(item.h)}px`, zIndex: focused && item.id === hoveredSlotId ? 20 : 5, ...toneStyleOf(item.regionId) },
        onMouseEnter: () => setHoveredSlotId(item.id),
        onMouseLeave: () => setHoveredSlotId(null),
      }, React.createElement('span', { className: 'aw-ov-slot-badge' }, String(item.index)));
    });
    nodes.push(createPortal(React.createElement('div', { className: 'aw-ov-slot-layer' }, boxes), overlayTarget));
  }
  if (labelWires.length > 0 && typeof document !== 'undefined') {
    const groups = labelWires.map((link) => {
      const { x1, y1, x2, y2 } = link;
      const dir = x2 >= x1 ? 1 : -1;
      const dx = Math.max(40, Math.abs(x2 - x1) * 0.48);
      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dir * dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dir * dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      const active = hoveredSlotId !== null && hoveredSlotId === link.id;
      const gCls = hoveredSlotId !== null ? (active ? 'aw-ov-label-wire-g is-active' : 'aw-ov-label-wire-g is-dim') : 'aw-ov-label-wire-g';
      return React.createElement('g', { key: link.id, className: gCls },
        React.createElement('path', { className: hoveredSlotId === null ? 'aw-ov-label-wire aw-ov-label-wire-draw' : 'aw-ov-label-wire', d, pathLength: 1 }),
        active ? React.createElement('path', { className: 'aw-ov-label-wire-flow', d, pathLength: 1 }) : null,
        React.createElement('circle', { className: 'aw-ov-label-wire-dot', cx: x1, cy: y1, r: 2.5 }),
        React.createElement('circle', { className: 'aw-ov-label-wire-dot', cx: x2, cy: y2, r: 2.8 }));
    });
    nodes.push(createPortal(
      React.createElement('svg', { className: 'aw-ov-label-wires', 'aria-hidden': 'true', key: `lw-${selectedRegionUi}` }, groups),
      document.body,
    ));
  }
  return React.createElement(React.Fragment, null, nodes) as unknown as React.ReactElement;
}
