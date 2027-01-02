/** 外壳预览示例页的公共部件：内容只从组件公开入口的 React 绑定消费，容器类只属于演示页自己（.demo-*），不手写资产类名结构，也不内联样式覆盖。 */
import * as React from 'react';
import { createReactButtonBinding } from '../../../frontend/components/button/index.ts';
import { createReactTableBinding } from '../../../frontend/components/table/index.ts';

const ReactButton = createReactButtonBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;
const ReactTable = createReactTableBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;

export interface ShellDemoAction {
  icon: string;
  label: string;
  variant?: 'solid' | 'plain' | 'text';
  tone?: 'brand' | 'danger' | 'success' | 'warning' | 'info';
}

const SHELL_DEMO_COLUMNS = [
  { field: 'name', headerName: '名称' },
  { field: 'state', headerName: '状态' },
  { field: 'updated', headerName: '更新时间' },
];

/**
 * 示例操作区：按钮由 button React 绑定产出，不手写 button / svg 结构。
 * `iconOnly` 时不出可见文案，只留 `aria-label` / `title`——窄端页头带只有一行高度，
 * 主操作不能因为放不下文字就整排消失。
 */
export function ShellDemoActions({ actions, iconOnly = false }: { actions: readonly ShellDemoAction[]; iconOnly?: boolean | undefined }): React.ReactElement {
  return React.createElement('div', { className: 'demo-actions' }, actions.map((action, index) => React.createElement(ReactButton, {
    key: index,
    icon: action.icon,
    ...(iconOnly ? { size: 'sm', 'aria-label': action.label, title: action.label } : {}),
    ...(action.variant === undefined ? {} : { variant: action.variant }),
    ...(action.tone === undefined ? {} : { tone: action.tone }),
  }, iconOnly ? undefined : action.label)));
}

/** 示例表格：由 table React 绑定产出，不手写 table / th / td 结构，也不给单元格写内联样式。 */
export function ShellDemoTable({ rows }: { rows: ReadonlyArray<Record<string, string>> }): React.ReactElement {
  return React.createElement(ReactTable, { columns: SHELL_DEMO_COLUMNS, rows: [...rows], rowKey: 'name' });
}
