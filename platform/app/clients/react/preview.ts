/**
 * 资产预览的客户端入口：预览页与统一应用走同一套布局绑定，不再注入字符串运行时。
 *
 * 首屏标记由服务端用同一份绑定渲染（保证截图与结构断言），客户端接管后由框架持有
 * 菜单、抽屉、主题等交互状态；载荷只带可序列化的模型、图标名与静态片段。
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { ReactCascadeDropdown, ReactSelect, ReactTabs } from '../../renderers/react/ui.ts';
import { createConsoleShellBinding } from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import { createTopnavShellBinding } from '../../../frontend/shells/implementations/topnav/src/bindings/react.ts';
import {
  attachDrawerA11y,
  createPartitionShellModelBinding,
  type PartitionReactApi,
  type PartitionShellModel,
  type PartitionSlotContext,
} from '../../../frontend/shells/implementations/partition/src/index.ts';

interface PreviewTopAction {
  id?: string;
  label?: string;
  iconId?: string;
  keep?: boolean;
  pressed?: boolean;
}

interface PreviewPayload {
  layout: 'console' | 'topnav' | 'partition';
  /** 分区外壳的接管载荷：模型 + 槽位标记 + 图标条标记，三者都由服务端同一份求值结果产出。 */
  shellModel?: PartitionShellModel;
  slotMarkup?: Record<string, string>;
  fillMarkup?: Record<string, string>;
  theme: string;
  /** 主题族；每套主题自带浅深模式，data-theme 由主题族与当前明暗派生。 */
  themeFamily?: string;
  model: Record<string, unknown>;
  topActions: PreviewTopAction[];
  iconNames: Record<string, string>;
  /** 预览载荷是 JSON：演示页与演示浮层只能以标记传输，客户端再包成节点交给外壳。 */
  pageMarkup: string;
  overlayMarkup: string;
}

/** 主题族 → data-theme 属性：与服务端预览文档同一派生规则，不硬编码单一主题。 */
function themeAttributeOf(family: string, dark: boolean): string {
  return `${family.replace(/-theme$/, '')}${dark ? '-dark' : ''}`;
}

declare global {
  interface Window {
    __KAIWU_PREVIEW__?: PreviewPayload;
  }
}

function iconRenderer(names: Record<string, string>): (iconId: string, options?: { size?: string; className?: string }) => React.ReactElement {
  return (iconId, options) => {
    const className = options?.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`;
    return React.createElement('svg', {
      className,
      'data-size': options?.size ?? 'md',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.75,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
      focusable: 'false',
    }, React.createElement('use', { href: `#icon-${names[iconId] ?? iconId}` }));
  };
}

/** 主题动作由预览客户端接管：同一个按钮切换文档主题，并换掉自身文案与按下态。 */
function themeActions(actions: readonly PreviewTopAction[], dark: boolean): PreviewTopAction[] {
  return actions.map((action) => action.id === 'theme'
    ? { ...action, iconId: dark ? 'sun' : 'moon', label: dark ? '浅色' : '深色', pressed: dark }
    : action);
}

function Preview({ payload }: { payload: PreviewPayload }): React.ReactElement {
  const family = payload.themeFamily ?? 'cockpit-theme';
  const [dark, setDark] = React.useState(payload.theme.endsWith('-dark'));
  React.useEffect(() => {
    document.documentElement.dataset.theme = themeAttributeOf(family, dark);
  }, [family, dark]);
  React.useEffect(() => {
    const onClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-top-action="theme"]') : null;
      if (target === null) return;
      event.preventDefault();
      setDark((prev) => !prev);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  const { page: _page, overlay: _overlay, ...shellModel } = payload.model;
  const model: Record<string, unknown> = {
    ...shellModel,
    topActions: themeActions(payload.topActions, dark),
    // 预览文档里的页面内容是服务端渲染好的演示标记；这里只把它包成节点交给外壳绑定，
    // 外壳本身不再接受字符串页面通道。
    page: payload.pageMarkup === '' ? null : React.createElement('div', { dangerouslySetInnerHTML: { __html: payload.pageMarkup } }),
    overlay: payload.overlayMarkup === '' ? null : React.createElement('div', { dangerouslySetInnerHTML: { __html: payload.overlayMarkup } }),
    icon: iconRenderer(payload.iconNames),
  };
  if (payload.layout === 'topnav') {
    const { TopnavShell } = createTopnavShellBinding(React);
    return React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, model);
  }
  const { ConsoleShell } = createConsoleShellBinding(React);
  return React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, model);
}

/**
 * 组件样例的客户端接管：服务端已用同一个绑定出首屏，这里按 `data-kw-mount` 用同一个绑定挂到原容器，
 * 选中、展开与键盘状态因此全部回到绑定自己手里，不靠任何页面级字符串脚本。
 */
function mountInteractive(): void {
  const registry: Record<string, React.ComponentType<Record<string, unknown>>> = {
    tabs: ReactTabs as unknown as React.ComponentType<Record<string, unknown>>,
    select: ReactSelect as unknown as React.ComponentType<Record<string, unknown>>,
    'cascade-dropdown': ReactCascadeDropdown as unknown as React.ComponentType<Record<string, unknown>>,
  };
  for (const node of document.querySelectorAll('[data-kw-mount]')) {
    const Component = registry[node.getAttribute('data-kw-mount') ?? ''];
    if (Component === undefined) continue;
    let props: Record<string, unknown> = {};
    try {
      props = JSON.parse(node.getAttribute('data-kw-props') ?? '{}') as Record<string, unknown>;
    } catch {
      continue;
    }
    createRoot(node).render(React.createElement(Component, props));
    // 预览宿主动作：样例声明「初始展开」时点一次自己的触发器，等价于用户点开，不改组件内部状态。
    if (node.getAttribute('data-kw-open') === 'trigger') {
      requestAnimationFrame(() => node.querySelector<HTMLElement>('[data-kw-cdrop-level]')?.click());
    }
  }
}

mountInteractive();

const payload = window.__KAIWU_PREVIEW__;
const container = document.getElementById('preview-root');
// 分区外壳预览的槽位内容已在服务端按分区注入，首屏标记即成品：
// 这里不接管容器，避免把成品标记清空重排；主题由预览文档的 data-theme 决定。
if (payload !== undefined && container !== null) {
  createRoot(container).render(React.createElement(payload.layout === 'partition' ? PartitionPreview : Preview, { payload }));
}

/**
 * 分区外壳的客户端接管：模型与槽位标记都来自服务端同一份求值结果，这里只做两件事——
 * 把标记塞回原位，把抽屉的开合交给 React 状态（于是 Esc / 焦点归还 / 滚动锁才有地方挂）。
 * 不重算几何、不重写内容：接管前后是同一个界面，只是它开始响应操作。
 */
function PartitionPreview({ payload }: { payload: PreviewPayload }): React.ReactElement {
  const model = payload.shellModel as PartitionShellModel;
  const slotMarkup = payload.slotMarkup ?? {};
  const fillMarkup = payload.fillMarkup ?? {};
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const openRef = React.useRef(drawerOpen);
  openRef.current = drawerOpen;
  const handleRef = React.useRef<ReturnType<typeof attachDrawerA11y> | null>(null);

  React.useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const drawer = root.querySelector<HTMLElement>('[data-kw-drawer]');
    const toggle = root.querySelector<HTMLElement>('[data-kw-drawer-open]');
    if (drawer === null || toggle === null) return;
    const handle = attachDrawerA11y({ drawer, toggle, isOpen: () => openRef.current, setOpen: setDrawerOpen });
    handleRef.current = handle;
    return () => {
      handle.detach();
      handleRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    handleRef.current?.sync(drawerOpen);
  }, [drawerOpen]);

  const PartitionShellModelView = React.useMemo(() => createPartitionShellModelBinding(React as unknown as PartitionReactApi), []);
  return React.createElement('div', { ref: rootRef, className: 'kw-preview-partition' },
    React.createElement(PartitionShellModelView as unknown as React.FC<Record<string, unknown>>, {
      model,
      drawer: { open: drawerOpen, onOpenChange: setDrawerOpen },
      // 接管只在标记外面套一个「不参与布局」的盒子：`display: contents` 让子节点直接成为外壳槽位里的项，
      // 与首屏（服务端直接渲染同一段内容）是同一棵盒子树。套一个普通 div 会多出一层块级盒子，
      // 横排的页签、导航条、账号会在接管后各自往下堆——那不是「同一界面开始响应操作」，而是换了一个界面。
      renderSlot: (context: PartitionSlotContext) => {
        const html = slotMarkup[context.slot.id];
        if (html === undefined) return null;
        return React.createElement('div', { className: 'kw-pt-slot-body', dangerouslySetInnerHTML: { __html: html } });
      },
      renderRegionFill: (cell: { readonly regionId: string }) => {
        const html = fillMarkup[cell.regionId];
        if (html === undefined) return null;
        return React.createElement('div', { className: 'kw-pt-slot-body', dangerouslySetInnerHTML: { __html: html } });
      },
    }));
}
