/**
 * 「运行与配置」画布的浏览器侧标准宿主（与 AssetOverviewHost / AssetWorkbenchHost 同级）：
 * 1. 视口尺寸：按真实设备宽高 `data-aw-w` / `data-aw-h` 等比缩放并居中，画布高度贴合窗口剩余空间；
 * 2. 选项导航：消费标准 ReactTabs 广播的 `kw:tabs-change`（仅 `rcfg-*` 前缀），用与真实落盘一致的
 *    `resolveTargetConfig` + `APP_SHAPES` 规则做预检——通过才改 URL 驱动选中与画布，预留/冲突不改 URL，
 *    通过平台标准 `Toast` 资产明确提示，绝不静默降级。
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import { createReactButtonBinding } from '../../../frontend/components/button/src/bindings/react.ts';
import { createReactToastBinding } from '../../../frontend/components/toast/src/bindings/react.ts';
import { resolveTargetConfig } from '../../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../../public/contracts/model-system/src/index.ts';
import { APP_SHAPES } from '../../app-shapes/index.ts';
import { createAppShapeCombinationChecker } from '../../../model/registry/switch.ts';

const h = React.createElement;
const RuntimeButton = createReactButtonBinding(React);
const RuntimeToast = createReactToastBinding(React);

const DIM_PARAM_MAP: Readonly<Record<string, { param: string; slot: string; label: string }>> = {
  'rcfg-framework': { param: 'cfgFw', slot: 'framework', label: '前端框架' },
  'rcfg-render': { param: 'cfgMode', slot: 'renderMode', label: '渲染方式' },
  'rcfg-storage': { param: 'cfgStore', slot: 'storage', label: '存储方式' },
  'rcfg-deploy': { param: 'cfgDeploy', slot: 'deployTarget', label: '部署目标' },
};

function patchRouteParams(patch: Record<string, string>): void {
  document.dispatchEvent(new CustomEvent('kw:route-params', { detail: { patch } }));
}

function pick<T extends HTMLElement>(root: ParentNode | null | undefined, selector: string): T | null {
  return root ? (root.querySelector(selector) as T | null) : null;
}

function readPageData(): { target: TargetConfig; catalog: readonly ModelRealizationEntry[]; brief: string } | null {
  const el = pick(document, 'script[data-rcfg-data]');
  if (!el || !el.textContent) return null;
  try {
    return JSON.parse(el.textContent) as { target: TargetConfig; catalog: readonly ModelRealizationEntry[]; brief: string };
  } catch {
    return null;
  }
}

function measureVisibleHeight(iframe: HTMLIFrameElement, fallback: number): number {
  try {
    const doc = iframe.contentDocument;
    const rootEl = doc?.getElementById('preview-root') ?? doc?.querySelector('.demo-page');
    if (!rootEl) return fallback;
    let bottom = 0;
    const rootTop = rootEl.getBoundingClientRect().top;
    for (const child of Array.from(rootEl.querySelectorAll('*'))) {
      const cs = doc.defaultView?.getComputedStyle(child);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (cs.position === 'absolute' || cs.position === 'fixed') continue;
      if (child.children.length > 0 && !(child instanceof HTMLElement && child.classList.contains('kw-row'))) {
        // 容器自身高度若由内容撑开已由叶子节点覆盖，继续向下统计真实文本/控件底部
      }
      const r = child.getBoundingClientRect();
      const relBottom = r.bottom - rootTop;
      if (r.height > 0 && r.height < 600 && relBottom > bottom && relBottom <= fallback) bottom = relBottom;
    }
    if (bottom === 0) {
      const h = rootEl.getBoundingClientRect().height;
      bottom = h > 0 && h < fallback ? h : 0;
    }
    return bottom > 0 ? Math.min(fallback, Math.ceil(bottom + 16)) : fallback;
  } catch {
    return fallback;
  }
}

export function RuntimeConfigCanvasHost(): React.ReactElement | null {
  const [notice, setNotice] = React.useState<{ key: number; text: string; tone: 'warning' | 'danger' } | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [copySlot, setCopySlot] = React.useState<HTMLElement | null>(null);

  // 画布等比缩放与高度贴合：URL 重渲染后由 MutationObserver 重新绑定新 iframe 与 viewport。
  React.useEffect(() => {
    let root: HTMLElement | null = null;
    let observer: ResizeObserver | null = null;
    const boundIframes = new Set<HTMLIFrameElement>();

    const layoutFrame = (): void => {
      const currentRoot = document.querySelector('[data-rcfg-root]') as HTMLElement | null;
      if (!currentRoot) return;
      if (root !== currentRoot) {
        root = currentRoot;
        observer?.disconnect();
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => { window.requestAnimationFrame(layoutFrame); });
          const c = pick(root, '[data-aw-ov-canvas]');
          if (c) observer.observe(c);
        }
        // 高度贴合当前内容区剩余空间（与资产总览 fitRoot 同一套几何口径）。
        const container = currentRoot.closest('[data-region="content"]') as HTMLElement | null ?? currentRoot.parentElement;
        if (container) {
          const cr = container.getBoundingClientRect();
          const rr = currentRoot.getBoundingClientRect();
          const top = rr.top - cr.top + container.scrollTop;
          const page = currentRoot.closest('#page');
          const padBottom = page ? (parseFloat(window.getComputedStyle(page).paddingBottom) || 0) : 0;
          const avail = Math.max(420, container.clientHeight - top - padBottom - 2);
          currentRoot.style.height = `${Math.round(avail)}px`;
        }
      }

      const canvas = pick(currentRoot, '[data-aw-ov-canvas]');
      const viewport = pick(currentRoot, '[data-rcfg-viewport]');
      const iframe = pick<HTMLIFrameElement>(currentRoot, 'iframe[data-rcfg-iframe]');
      if (!canvas || !viewport || !iframe) return;

      const cs = window.getComputedStyle(canvas);
      const availW = canvas.clientWidth - (parseFloat(cs.paddingLeft || '0') || 0) - (parseFloat(cs.paddingRight || '0') || 0);
      const availH = canvas.clientHeight - (parseFloat(cs.paddingTop || '0') || 0) - (parseFloat(cs.paddingBottom || '0') || 0);
      if (availW <= 0 || availH <= 0) return;
      const w = Number(iframe.getAttribute('data-aw-w') || 1440);
      const rawH = Number(iframe.getAttribute('data-aw-h') || 900);
      const visH = measureVisibleHeight(iframe, rawH);
      const scale = Math.min(availW / w, availH / rawH, 1);
      viewport.style.width = `${Math.max(1, Math.round(w * scale))}px`;
      viewport.style.height = `${Math.max(1, Math.round(visH * scale))}px`;
      iframe.style.width = `${w}px`;
      iframe.style.height = `${rawH}px`;
      iframe.style.transform = `scale(${scale})`;

      if (!boundIframes.has(iframe)) {
        boundIframes.add(iframe);
        iframe.addEventListener('load', () => {
          layoutFrame();
          for (let tick = 1; tick <= 10; tick += 1) window.setTimeout(layoutFrame, tick * 300);
        });
      }
    };

    const scheduleLayout = (): void => { window.requestAnimationFrame(layoutFrame); };
    const onWindowResize = (): void => scheduleLayout();

    const domObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes.length > 0 || m.removedNodes.length > 0) { scheduleLayout(); break; }
      }
      setCopySlot(pick(document, '[data-rcfg-copy-slot]'));
    });

    layoutFrame();
    setCopySlot(pick(document, '[data-rcfg-copy-slot]'));
    domObserver.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', onWindowResize);

    return () => {
      observer?.disconnect();
      domObserver.disconnect();
      window.removeEventListener('resize', onWindowResize);
    };
  }, []);

  // 页签选择 → 预检 → URL 参数导航（受控页签只有 URL 真更新才改选中态）。
  React.useEffect(() => {
    const onTabsChange = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail ?? {};
      const { key, value } = detail;
      if (!key || value === undefined || !key.startsWith('rcfg-')) return;

      if (key === 'rcfg-shell') { patchRouteParams({ mShell: value }); return; }
      if (key === 'rcfg-theme') { patchRouteParams({ theme: value }); return; }
      if (key === 'rcfg-end') { patchRouteParams({ ends: value }); return; }

      const meta = DIM_PARAM_MAP[key];
      if (!meta) return;
      const data = readPageData();
      if (!data) return;

      const nextTarget = { ...data.target, [meta.slot]: value } as TargetConfig;
      const checkCombination = createAppShapeCombinationChecker(Object.values(APP_SHAPES));
      const res = resolveTargetConfig(nextTarget, data.catalog, { checkCombination });
      if (res.ok) {
        patchRouteParams({ [meta.param]: value });
        return;
      }

      const code = res.issues[0]?.code ?? '';
      const nextNotice = code === 'REALIZATION_RESERVED'
        ? { text: `${meta.label}的这个选项是预留位，实现尚未完成，已保持当前配置。`, tone: 'warning' as const }
        : { text: `这组搭配不在平台支持的组合形态里（${meta.label}已拦截），未切换。`, tone: 'danger' as const };
      setNotice({ key: Date.now(), ...nextNotice });
    };

    document.addEventListener('kw:tabs-change', onTabsChange);
    return () => document.removeEventListener('kw:tabs-change', onTabsChange);
  }, []);

  // 预留提示自动消失（4.5s），关闭按钮与控制器同步清理定时器。
  React.useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const onCopyBrief = (): void => {
    const brief = readPageData()?.brief ?? '';
    if (!brief || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(brief).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const toastNode = notice
    ? h('div', { className: 'kw-toast-region', 'data-rcfg-toast': '', 'data-rcfg-notice': '' },
        h(RuntimeToast as React.FC<Record<string, unknown>>, {
          key: notice.key, tone: notice.tone, open: true, dismissible: true,
          onClose: () => setNotice(null),
        }, notice.text))
    : null;

  const copyNode = copySlot && copySlot.isConnected
    ? createPortal(
        h(RuntimeButton as (props: Record<string, unknown>, label?: string) => React.ReactElement, {
          variant: 'plain', tone: 'brand', size: 'sm', 'data-rcfg-copy': '', onClick: onCopyBrief,
        }, copied ? '已复制' : '复制简报'),
        copySlot,
      )
    : null;

  return toastNode || copyNode ? h(React.Fragment, null, toastNode, copyNode) : null;
}
