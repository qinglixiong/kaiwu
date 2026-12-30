import type { VNode, SerializeOptions } from './types.d.ts';
export type { SerializeOptions } from './types.d.ts';

// Table 能力资产 · VNode → HTML 字符串（协议 01-html-serialize-v1 的随包实现）
//   与 A01 headless/serialize 同口径：布尔属性、style 对象、void 元素、事件函数默认拒绝、omit 显式丢弃。
//   安全边界：属性名白名单字符、危险 URL 协议拒绝、script/style 原始文本需显式可信声明。
import { escapeHtml } from '#kaiwu/view-runtime';

export const SERIALIZE_PROTOCOL = '01-html-serialize-v1';

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW_TEXT_TAGS = new Set(['script', 'style']);
const ATTR_NAME_RE = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'cite', 'data', 'poster', 'background', 'xlink:href']);
const DANGEROUS_URL_RE = /^(?:javascript|vbscript)\s*:|^data:(?:text\/html|application\/xhtml\+xml)/i;
const kebab = (name: string): string => name.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function assertSafeUrl(attr: string, value: unknown): unknown {
  const normalized = String(value ?? '').replace(/[\u0000-\u001F\u007F\s]+/g, '').toLowerCase();
  if (DANGEROUS_URL_RE.test(normalized)) {
    throw new Error(`renderTableHtml 拒绝危险 URL 属性 ${attr}：不允许可执行协议（javascript:/vbscript:/data:text/html）`);
  }
  return value;
}

function styleText(style: unknown): string {
  if (typeof style === 'string') return style;
  if (!isRecord(style)) return '';
  return Object.entries(style)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${kebab(k)}:${String(v)}`)
    .join(';');
}

function propsText(props: Record<string, unknown> = {}, options: SerializeOptions = {}, used: string[] = []): string {
  const parts: string[] = [];
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    const key = rawKey === 'className' ? 'class' : rawKey;
    if (!ATTR_NAME_RE.test(key)) throw new Error(`renderTableHtml 拒绝非法属性名：${key}`);
    if (/^on[A-Za-z]/.test(key)) {
      if (options.eventHandlers === 'omit') continue;
      throw new Error(`renderTableHtml 不支持事件属性 ${key}：静态字符串渲染请用 data-* 钩子，确需丢弃传 { eventHandlers: 'omit' }`);
    }
    if (key === 'style') {
      const t = styleText(value);
      if (t) parts.push(`style="${escapeHtml(t)}"`);
      continue;
    }
    if (key === 'key' || key === 'ref') continue;
    if (URL_ATTRS.has(key.toLowerCase())) assertSafeUrl(key, value);
    if (Array.isArray(value)) { parts.push(`${key}="${escapeHtml(value.join(' '))}"`); continue; }
    if (value === true) { parts.push(key); continue; }
    used.push(key);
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

function renderVNode(node: unknown, raw: boolean, options: SerializeOptions): string {
  if (node === undefined || node === null) return '';
  if (typeof node !== 'object') return raw ? String(node) : escapeHtml(node);
  const record = node as Record<string, unknown>;
  const tag = record['tag'];
  const props = isRecord(record['props']) ? record['props'] : undefined;
  const children = record['children'];
  if (tag === '#fragment' || tag === '#portal') return childrenText(children, raw, options);
  if (typeof tag !== 'string' || !/^[A-Za-z][A-Za-z0-9:-]*$/.test(tag)) throw new Error('renderTableHtml 收到非法 VNode：缺 tag 或 tag 非法');
  const isRaw = raw || RAW_TEXT_TAGS.has(tag);
  if (RAW_TEXT_TAGS.has(tag) && options.allowRawText !== true && children !== undefined && children !== null && children !== '') {
    throw new Error(`renderTableHtml 拒绝 <${tag}> 原始文本子节点：仅可信静态内容可传 { allowRawText: true }`);
  }
  const inner = childrenText(children, isRaw, options);
  if (VOID_TAGS.has(tag)) {
    if (inner) throw new Error(`renderTableHtml：空元素 <${tag}> 不得带子节点`);
    return `<${tag}${propsText(props, options)}>`;
  }
  return `<${tag}${propsText(props, options)}>${inner}</${tag}>`;
}

export function renderToHtml(node: unknown, options: SerializeOptions = {}): string {
  return renderVNode(node, false, options);
}
