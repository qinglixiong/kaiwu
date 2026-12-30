/**
 * switch 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构、role=switch 语义与状态文案由 Switch() 唯一产出；本文件只做 React props/事件映射。
 */
import { Switch } from '../component.ts';
import type { SwitchProps } from '../component.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

export interface ReactSwitchApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useId?(): string;
}

export type ReactSwitchProps = SwitchProps & { children?: unknown };

function translateNode(
  React: Parameters<typeof toReactSwitchNode>[0],
  node: unknown,
  key: string | number | undefined,
  merge?: (props: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  return toReact(React as ReactApi, node, {
    ...(key === undefined ? {} : { key }),
    ...(merge ? { controlMerge: merge } : {}),
  });
}

export function toReactSwitchNode(React: ReactSwitchApi, node: unknown, key?: string | number): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
}

interface SwitchDomEvent {
  target?: { checked?: unknown; value?: unknown } | null;
}

/** 创建注入 React 运行时的 Switch 组件；onChange 输出与契约一致的 { checked, value }。 */
export function createReactSwitchBinding(React: ReactSwitchApi): (props?: ReactSwitchProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactSwitchBinding 需要注入 React.createElement');
  }
  const useId = React.useId?.bind(React);

  return function ReactSwitch(props: ReactSwitchProps = {}): unknown {
    const { children, onChange, ...rest } = props;
    const generatedId = useId ? useId() : undefined;
    const needsId = rest.id === undefined && (children !== undefined || rest.label !== undefined || rest.hint !== undefined || rest.error !== undefined);
    const viewProps: SwitchProps = {
      ...rest,
      ...(needsId ? { id: generatedId } : {}),
      onChange: (info: { checked: boolean; value?: string | undefined }): void => onChange?.(info),
    };
    const node = Switch(viewProps, children as never);
    return translateNode(React, node, undefined, (inputProps) => ({
      ...inputProps,
      ...(typeof rest.checked === 'boolean' ? { checked: rest.checked } : {}),
      onChange: (event: SwitchDomEvent) => {
        const target = event?.target;
        onChange?.({ checked: Boolean(target?.checked), value: target?.value === undefined ? undefined : String(target.value) });
      },
    }));
  };
}