// VNode → HTML 序列化（01-html-serialize-v1）：静态与首屏输出走这里，转义与可执行协议防护在这里统一把关。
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

const ESCAPE_MAP: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch] ?? ch);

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
 * @param node
 * @param options 默认 eventHandlers='error'（带事件属性直接报错）、allowRawText=false（原始文本需可信声明）
 */
export function renderToHtml(node: unknown, options: SerializeOptions = {}): string {
  return renderVNode(node, false, options);
}
