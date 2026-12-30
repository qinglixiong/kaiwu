/**
 * View IR（视图中间表示）目标态契约：
 * 无头组件核心与框架无关，统一产出/归一化为 View IR；React/Vue 绑定是 View IR 的两个编译后端（toReact / toVue）。
 * 该契约不依赖任何框架类型，附纯函数校验器。
 */
import type { JsonSchema } from '../shared/index.ts';

export type ViewIrNode = ViewIrElement | ViewIrText | ViewIrFragment;

export interface ViewIrElement {
  readonly kind: 'element';
  readonly tag: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly ViewIrNode[];
}

export interface ViewIrText {
  readonly kind: 'text';
  readonly text: string;
}

export interface ViewIrFragment {
  readonly kind: 'fragment';
  readonly children: readonly ViewIrNode[];
}

/** View IR 结构自身的 Schema 契约（机读，供外部工具与代码生成器消费）。 */
export const VIEW_IR_SCHEMA: JsonSchema = {
  $defs: {
    node: {
      oneOf: [
        {
          type: 'object',
          required: ['kind', 'tag', 'props', 'children'],
          properties: {
            kind: { type: 'string', const: 'element' },
            tag: { type: 'string', minLength: 1 },
            props: { type: 'object' },
            children: { type: 'array', items: { $ref: '#/$defs/node' } },
          },
        },
        {
          type: 'object',
          required: ['kind', 'text'],
          properties: {
            kind: { type: 'string', const: 'text' },
            text: { type: 'string' },
          },
        },
        {
          type: 'object',
          required: ['kind', 'children'],
          properties: {
            kind: { type: 'string', const: 'fragment' },
            children: { type: 'array', items: { $ref: '#/$defs/node' } },
          },
        },
      ],
    },
  },
  $ref: '#/$defs/node',
};

/** 递归校验 View IR 树结构（绕过 JSON Schema 递归开销同时给出可读路径错误）。 */
export function validateViewIr(value: unknown, path = '$'): string[] {
  if (!value || typeof value !== 'object') return [`${path}: View IR 节点必须是对象`];
  const node = value as Record<string, unknown>;
  const errors: string[] = [];
  if (node.kind === 'text') {
    if (typeof node.text !== 'string') errors.push(`${path}.text: 必须是字符串`);
    return errors;
  }
  if (node.kind === 'fragment') {
    if (!Array.isArray(node.children)) return [`${path}.children: fragment 必须含 children 数组`];
    node.children.forEach((child, i) => errors.push(...validateViewIr(child, `${path}.children[${i}]`)));
    return errors;
  }
  if (node.kind === 'element') {
    if (typeof node.tag !== 'string' || !node.tag.trim()) errors.push(`${path}.tag: element 必须含非空 tag`);
    if (!node.props || typeof node.props !== 'object' || Array.isArray(node.props)) errors.push(`${path}.props: 必须是对象`);
    if (!Array.isArray(node.children)) {
      errors.push(`${path}.children: element 必须含 children 数组`);
    } else {
      node.children.forEach((child, i) => errors.push(...validateViewIr(child, `${path}.children[${i}]`)));
    }
    return errors;
  }
  return [`${path}.kind: 未知 View IR 类型 ${String(node.kind)}`];
}

/** 将平台无头组件产出的声明式 VNode（{tag, props, children}）归一化为标准 View IR。 */
export function vnodeToViewIr(vnode: unknown): ViewIrNode {
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) {
    return { kind: 'text', text: '' };
  }
  if (typeof vnode === 'string' || typeof vnode === 'number') {
    return { kind: 'text', text: String(vnode) };
  }
  if (Array.isArray(vnode)) {
    return { kind: 'fragment', children: vnode.map(vnodeToViewIr) };
  }
  if (typeof vnode !== 'object') {
    return { kind: 'text', text: String(vnode) };
  }
  const obj = vnode as Record<string, unknown>;
  const rawChildren = Array.isArray(obj['children']) ? obj['children'] : [];
  const props: Record<string, unknown> = {};
  if (obj['props'] && typeof obj['props'] === 'object') {
    for (const [k, v] of Object.entries(obj['props'] as Record<string, unknown>)) props[k] = v;
  }
  return {
    kind: 'element',
    tag: typeof obj['tag'] === 'string' ? obj['tag'] : 'div',
    props,
    children: rawChildren.map(vnodeToViewIr),
  };
}
