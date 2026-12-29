/**
 * 资产预览的客户端入口：预览页与统一应用走同一套布局绑定，不再注入字符串运行时。
 *
 * 首屏标记由服务端用同一份绑定渲染（保证截图与结构断言），客户端接管后由框架持有
 * 菜单、抽屉、主题等交互状态；载荷只带可序列化的模型、图标名与静态片段。
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { createConsoleShellBinding } from '../../frontend/layouts/console/src/bindings/react.ts';
import { createTopnavShellBinding } from '../../frontend/layouts/topnav/src/bindings/react.ts';

interface PreviewTopAction {
  id?: string;
  label?: string;
  iconId?: string;
  keep?: boolean;
  pressed?: boolean;
}

interface PreviewPayload {
  layout: 'console' | 'topnav';
  theme: string;
  model: Record<string, unknown>;
  topActions: PreviewTopAction[];
  iconNames: Record<string, string>;
  pageMarkup: string;
  overlayMarkup: string;
}

const DARK = 'cockpit-dark';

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

function applyTheme(dark: boolean): void {
  document.documentElement.dataset.theme = dark ? DARK : 'cockpit';
}

function Preview({ payload }: { payload: PreviewPayload }): React.ReactElement {
  const [dark, setDark] = React.useState(payload.theme === DARK);
  React.useEffect(() => { applyTheme(dark); }, [dark]);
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
  const model: Record<string, unknown> = {
    ...payload.model,
    topActions: themeActions(payload.topActions, dark),
    pageMarkup: payload.pageMarkup,
    overlayMarkup: payload.overlayMarkup,
    icon: iconRenderer(payload.iconNames),
  };
  if (payload.layout === 'topnav') {
    const { TopnavShell } = createTopnavShellBinding(React);
    return React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, model);
  }
  const { ConsoleShell } = createConsoleShellBinding(React);
  return React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, model);
}

const payload = window.__KAIWU_PREVIEW__;
const container = document.getElementById('preview-root');
if (payload !== undefined && container !== null) {
  createRoot(container).render(React.createElement(Preview, { payload }));
}
