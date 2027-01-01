/**
 * Vue DOM 属性归一化：把 React 风格驼峰属性键映射为 Vue `h` 期望的 DOM prop，
 * 保证 Vue 与 React 薄绑定产出同一套 DOM class / 事件名 / id 契约。
 */
import { h } from 'vue';

const EVENT_ALIASES: Readonly<Record<string, string>> = {
  DoubleClick: 'Dblclick',
};

export function vueProps(props: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined) continue;
    if (key === 'className') { out['class'] = value; continue; }
    if (key === 'htmlFor') { out['for'] = value; continue; }
    if (key.length > 2 && key.startsWith('on') && typeof value === 'function') {
      const raw = key.slice(2);
      const event = EVENT_ALIASES[raw] ?? (raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());
      out[`on${event}`] = value;
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function vh(type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
  const flat = children.flat(Infinity).filter((child) => child !== undefined && child !== false);
  return h(type as never, vueProps(props) as never, flat.length > 0 ? (flat as never) : undefined);
}
