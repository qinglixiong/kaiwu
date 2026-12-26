// 随包轻量运行时（拷源码来自 A01 headless/vnode.mjs、serialize.mjs、standard-props.mjs）
// A01 视图层 · 框架无关 VNode 协议（01-vnode-v1）
//   vnode = { tag, props?, children? } | { tag: '#portal', children } | { tag: '#fragment', children }
//   - props 用 DOM 属性名（class/for/tabindex/aria-*/data-*/style）；style 为对象
//   - 事件写在 props 里：on<DOM事件名>（如 onClick / onKeydown / onInput / onPointerenter），值是 (event) => void；
//     采用「on + 首字母大写 + 其余小写」的稳定拼写（Vue/Web Components 原生一致，React 宿主映射为 onKeyDown 等）
//   - 不出现任何框架词（React/Vue/hook/jsx），宿主 A08 负责翻译成真实宿主节点。
export const VNODE_PROTOCOL = '01-vnode-v1';

export type VNodeChild = VNode | string | number | null | undefined | false;

export interface VNode {
  tag: string;
  props: Record<string, unknown>;
  children?: VNodeChild[];
}

export const cls = (...xs: Array<string | false | null | undefined>): string => xs.filter(Boolean).join(' ');

function isChildValue(value: unknown): value is VNodeChild {
  return value !== undefined && value !== null && value !== false;
}

export const h = (tag: string, props: Record<string, unknown> = {}, children?: unknown): VNode => {
  const node: VNode = { tag, props };
  if (children !== undefined && children !== null) {
    const list: unknown[] = Array.isArray(children) ? children : [children];
    node.children = list.filter(isChildValue);
  }
  return node;
};

function flattenChildren(children: unknown): VNodeChild[] {
  const list: unknown[] = Array.isArray(children) ? children.flat(Infinity) : [children];
  return list.filter(isChildValue);
}

export const portal = (children: unknown): VNode => ({ tag: '#portal', props: {}, children: flattenChildren(children) });
export const fragment = (children: unknown): VNode => ({ tag: '#fragment', props: {}, children: flattenChildren(children) });
export const text = (value: unknown): string => (value === undefined || value === null || value === false ? '' : String(value));

export interface IconVNodeExtra {
  className?: string;
  [key: string]: unknown;
}

export const iconVNode = (
  name: string,
  size = 'sm',
  tone = 'inherit',
  extra: IconVNodeExtra = {},
): VNode =>
  h(
    'svg',
    { class: cls('hs-icon', extra.className), 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false' },
    h('use', { href: `#icon-${name}` }),
  );

const ESCAPE_MAP: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch] ?? ch);
// A01 视图层 · 标准组件声明式入口共用属性校验（与 A10 清单登记属性一一对应）
// 规则：未知属性直接拒绝、枚举越界抛 RangeError、布尔/函数类型显式校验；防止页面私加暗参数。
export function assertProps(
  name: string,
  props: unknown,
  allowed: readonly string[],
  { allowDataAria = false }: { allowDataAria?: boolean } = {},
): void {
  if (props === null || typeof props !== 'object' || Array.isArray(props)) {
    throw new TypeError(`${name} 第一个参数必须是属性对象`);
  }
  for (const key of Object.keys(props)) {
    if (allowed.includes(key)) continue;
    if (allowDataAria && /^(data|aria)-[a-z][a-z0-9-]*$/.test(key)) continue;
    throw new TypeError(`${name} 未登记属性：${key}`);
  }
}

/** 提取 data-* / aria-* 透传属性（与 Button 同一约定；组件自身已声明的 aria 属性优先）。 */
export function pickDataAriaProps(props: unknown, allowed: readonly string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const source: Record<string, unknown> = props && typeof props === 'object' ? (props as Record<string, unknown>) : {};
  for (const [key, value] of Object.entries(source)) {
    if (allowed.includes(key)) continue;
    if (/^(data|aria)-[a-z][a-z0-9-]*$/.test(key) && value !== undefined) out[key] = value;
  }
  return out;
}

export function pickEnum<T extends string>(
  name: string,
  prop: string,
  value: unknown,
  list: readonly T[],
  fallback: T,
): T {
  const v: unknown = value === undefined ? fallback : value;
  const allowed: readonly string[] = list;
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new RangeError(`${name} 属性 ${prop} 不在标准取值内：${String(v)}（允许：${list.join(' / ')}）`);
  }
  return v as T;
}

export function pickBool(name: string, prop: string, value: unknown): boolean {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new TypeError(`${name} 属性 ${prop} 必须是布尔值`);
  }
  return Boolean(value);
}

export function pickFn<T>(name: string, prop: string, value: unknown): T | undefined {
  if (value !== undefined && typeof value !== 'function') {
    throw new TypeError(`${name} 属性 ${prop} 必须是函数`);
  }
  return value as T | undefined;
}
export const SERIALIZE_PROTOCOL = '01-html-serialize-v1';

export interface SerializeOptions {
  eventHandlers?: 'error' | 'omit';
  allowRawText?: boolean;
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);
const RAW_TEXT_TAGS = new Set(['script', 'style']);
const ATTR_NAME_RE = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;
const TAG_NAME_RE = /^[A-Za-z][A-Za-z0-9:-]*$/;
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'cite', 'data', 'poster', 'background', 'xlink:href']);
const DANGEROUS_URL_RE = /^(?:javascript|vbscript)\s*:|^data:(?:text\/html|application\/xhtml\+xml)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** 校验 URL 属性：剥离控制字符与空白后拒绝可执行协议（防止 java\nscript: 绕过） */
export function assertSafeUrl(attr: string, value: unknown): unknown {
  const normalized = String(value ?? '').replace(/[\u0000-\u001F\u007F\s]+/g, '').toLowerCase();
  if (DANGEROUS_URL_RE.test(normalized)) {
    throw new Error(`renderToHtml 拒绝危险 URL 属性 ${attr}：不允许可执行协议（javascript:/vbscript:/data:text/html）`);
  }
  return value;
}

const kebab = (name: string): string => name.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);

function styleText(style: unknown): string {
  if (typeof style === 'string') return style;
  if (!isRecord(style)) return '';
  return Object.entries(style)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${kebab(k)}:${String(v)}`)
    .join(';');
}

function propsText(props: Record<string, unknown> = {}, options: SerializeOptions = {}): string {
  const parts: string[] = [];
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    const key = rawKey === 'className' ? 'class' : rawKey;
    if (!ATTR_NAME_RE.test(key)) throw new Error(`renderToHtml 拒绝非法属性名：${key}`);
    if (/^on[A-Za-z]/.test(key)) {
      if (options.eventHandlers === 'omit') continue;
      throw new Error(`renderToHtml 不支持事件属性 ${key}：静态字符串渲染请在渲染层用 data-* 约定事件，由客户端脚本接管；确需丢弃请传 { eventHandlers: 'omit' }`);
    }
    if (key === 'style') {
      const textValue = styleText(value);
      if (textValue) parts.push(`style="${escapeHtml(textValue)}"`);
      continue;
    }
    if (key === 'key' || key === 'ref') continue;
    if (URL_ATTRS.has(key.toLowerCase())) assertSafeUrl(key, value);
    if (Array.isArray(value)) { parts.push(`${key}="${escapeHtml(value.join(' '))}"`); continue; }
    if (value === true) { parts.push(key); continue; }
    parts.push(`${key}="${escapeHtml(value)}"`);
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}

function childrenText(children: unknown, raw: boolean, options: SerializeOptions): string {
  if (children === undefined || children === null || children === false) return '';
  if (Array.isArray(children)) return children.map((c) => childrenText(c, raw, options)).join('');
  if (typeof children !== 'object') return raw ? String(children) : escapeHtml(children);
  return renderVNode(children, raw, options);
}

function renderVNode(node: unknown, raw = false, options: SerializeOptions = {}): string {
  if (node === undefined || node === null || node === false) return '';
  if (typeof node !== 'object') return raw ? String(node) : escapeHtml(node);
  const record = node as Record<string, unknown>;
  const tag = record['tag'];
  const props = isRecord(record['props']) ? record['props'] : undefined;
  const children = record['children'];
  if (tag === '#fragment' || tag === '#portal') return childrenText(children, raw, options);
  if (typeof tag !== 'string' || !TAG_NAME_RE.test(tag)) throw new Error('renderToHtml 收到非法 VNode：缺 tag 或 tag 非法');
  if (RAW_TEXT_TAGS.has(tag) && options.allowRawText !== true
    && children !== undefined && children !== null && children !== '') {
    throw new Error(`renderToHtml 拒绝 <${tag}> 原始文本子节点：仅可信静态内容可传 { allowRawText: true }`);
  }
  const inner = childrenText(children, raw || RAW_TEXT_TAGS.has(tag), options);
  if (VOID_TAGS.has(tag)) {
    if (inner) throw new Error(`renderToHtml：空元素 <${tag}> 不得带子节点`);
    return `<${tag}${propsText(props, options)}>`;
  }
  return `<${tag}${propsText(props, options)}>${inner}</${tag}>`;
}

/**
 * 把一个 VNode（或 VNode 数组、字符串）序列化为 HTML 字符串。
 * @param {object|string|Array} node
 * @param {{ eventHandlers?: 'error'|'omit', allowRawText?: boolean }} [options]
 *   默认 eventHandlers='error'（带事件属性直接报错）、allowRawText=false（原始文本需可信声明）
 */
export function renderToHtml(node: unknown, options: SerializeOptions = {}): string {
  return renderVNode(node, false, options);
}
