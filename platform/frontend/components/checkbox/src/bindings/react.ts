/**
 * checkbox 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构、无障碍语义与类名由 Checkbox() 唯一产出；本文件只做 React props/事件映射。
 */
import { Checkbox } from '../component.ts';
import type { CheckboxProps } from '../component.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

export interface ReactCheckboxApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useId?(): string;
}

export type ReactCheckboxProps = CheckboxProps & { children?: unknown };

function translateNode(
  React: Parameters<typeof toReactCheckboxNode>[0],
  node: unknown,
  key: string | number | undefined,
  merge?: (props: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  return toReact(React as ReactApi, node, {
    ...(key === undefined ? {} : { key }),
    ...(merge ? { controlMerge: merge } : {}),
  });
}

export function toReactCheckboxNode(React: ReactCheckboxApi, node: unknown, key?: string | number): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
}

interface CheckboxDomEvent {
  target?: { checked?: unknown; value?: unknown } | null;
}

/** 创建注入 React 运行时的 Checkbox 组件；onChange 输出与契约一致的 { checked, value }。 */
export function createReactCheckboxBinding(React: ReactCheckboxApi): (props?: ReactCheckboxProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactCheckboxBinding 需要注入 React.createElement');
  }
  const useId = React.useId?.bind(React);

  return function ReactCheckbox(props: ReactCheckboxProps = {}): unknown {
    const { children, onChange, ...rest } = props;
    const generatedId = useId ? useId() : undefined;
    const needsId = rest.id === undefined && (children !== undefined || rest.label !== undefined || rest.hint !== undefined || rest.error !== undefined);
    const viewProps: CheckboxProps = {
      ...rest,
      ...(needsId ? { id: generatedId } : {}),
      onChange: (info: { checked: boolean; value?: string | undefined }): void => onChange?.(info),
    };
    const node = Checkbox(viewProps, children as never);
    return translateNode(React, node, undefined, (inputProps) => ({
      ...inputProps,
      ...(typeof rest.checked === 'boolean' ? { checked: rest.checked } : {}),
      onChange: (event: CheckboxDomEvent) => {
        const target = event?.target;
        onChange?.({ checked: Boolean(target?.checked), value: target?.value === undefined ? undefined : String(target.value) });
      },
    }));
  };
}