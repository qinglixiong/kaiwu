/** 平台应用对框架绑定的统一消费入口：页面与浮层用 React 节点组合，组件结构仍由各资产公开绑定产出。 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReactButtonBinding } from '../frontend/components/button/src/bindings/react.ts';
import { createReactTableBinding } from '../frontend/components/table/src/bindings/react.ts';
import { createReactInputBinding } from '../frontend/components/input/src/bindings/react.ts';
import { createReactSelectBinding } from '../frontend/components/select/src/bindings/react.ts';
import { createReactCheckboxBinding } from '../frontend/components/checkbox/src/bindings/react.ts';
import { createReactDialogBinding } from '../frontend/components/dialog/src/bindings/react.ts';
import { createReactTabsBinding } from '../frontend/components/tabs/src/bindings/react.ts';
import { createReactToastBinding } from '../frontend/components/toast/src/bindings/react.ts';
import { createReactSwitchBinding } from '../frontend/components/switch/src/bindings/react.ts';
import { createReactListTemplateBinding } from '../frontend/templates/list/index.ts';
import type { ListTemplateProps } from '../frontend/templates/list/index.ts';
import type { ButtonProps } from '../frontend/components/button/contract.d.ts';
import type { ModulePageResult } from './types.ts';

/** Button 资产的 React 公开绑定。 */
export const ReactButton = createReactButtonBinding(React);

/** Table 资产的 React 公开绑定。 */
export const ReactTable = createReactTableBinding(React) as unknown as React.FC<Record<string, unknown>>;

/** Input / Select / Checkbox / Dialog 资产的 React 公开绑定。 */
export const ReactInput = createReactInputBinding(React) as unknown as React.FC<Record<string, unknown>>;
export const ReactSelect = createReactSelectBinding(React) as unknown as React.FC<Record<string, unknown>>;
export const ReactCheckbox = createReactCheckboxBinding(React) as unknown as React.FC<Record<string, unknown>>;
export const ReactDialog = createReactDialogBinding(React) as unknown as React.FC<Record<string, unknown>>;
/** Tabs 资产的 React 公开绑定（SSR/客户端共用同一结构）。 */
export const ReactTabs = createReactTabsBinding(React) as unknown as React.FC<Record<string, unknown>>;
/** Toast 资产的 React 公开绑定。 */
export const ReactToast = createReactToastBinding(React) as unknown as React.FC<Record<string, unknown>>;
/** Switch 资产的 React 公开绑定。 */
export const ReactSwitch = createReactSwitchBinding(React) as unknown as React.FC<Record<string, unknown>>;

/** 列表页模板的 React 公开绑定。 */
export const ReactListTemplate = createReactListTemplateBinding(React) as unknown as React.FC<Record<string, unknown>>;

export function RPageHead(props: { title: string; subtitle: string; actions?: React.ReactNode }): React.ReactElement {
  return React.createElement('div', { className: 'kw-page-head' },
    React.createElement('h1', null, props.title),
    React.createElement('span', { className: 'kw-sub' }, props.subtitle),
    props.actions === undefined ? null : React.createElement('div', { className: 'kw-actions' }, props.actions));
}

export type ReactBadgeTone = 'ok' | 'warn' | 'danger' | 'neutral';

export function RBadge(props: { tone?: ReactBadgeTone; children?: React.ReactNode }): React.ReactElement {
  return React.createElement('span', { className: `kw-badge kw-badge--${props.tone ?? 'neutral'}` }, props.children);
}

export function REmptyState(props: { message: string; action?: React.ReactNode }): React.ReactElement {
  return React.createElement('div', { className: 'kw-empty' },
    React.createElement('p', null, props.message),
    props.action ?? null);
}

export function RButton(props: ButtonProps, label?: string | number): React.ReactElement {
  return ReactButton(props, label) as React.ReactElement;
}

/** 页面结果：同时保留框架节点（壳内直接渲染）与序列化 HTML（API 片段）。 */
export function reactPage(title: string, react: React.ReactNode): ModulePageResult {
  return { title, react, html: renderToStaticMarkup(React.createElement(React.Fragment, null, react)) };
}

/** 迁移期统一出口：模块若已返回框架节点则序列化为 HTML，否则沿用字符串。 */
export function modulePageHtml(page: ModulePageResult): string {
  if (page.react !== undefined) return renderToStaticMarkup(React.createElement(React.Fragment, null, page.react));
  return page.html ?? '';
}
