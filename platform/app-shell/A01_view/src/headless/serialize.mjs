// A01 视图层 · VNode → HTML 字符串序列化（01-html-serialize-v1）
//   作用：让「纯函数字符串渲染」的项目（render.ts 返回 HTML 字符串、可做快照测试）也能直接消费 A01 组件，
//        不必为了用组件而把整个前端改成 VNode + hydrate。组件真源仍只有 A01 一处。
//   口径（与 A08 宿主渲染保持一致）：
//     - tag 为 '#fragment' / '#portal' 时输出子节点拼接（静态产物不能保留占位符，交互由 A08/A02 接管）
//     - props 用 DOM 属性名；class 支持字符串；style 支持对象（camelCase 自动转 kebab-case）
//     - 布尔属性 true 输出同名属性、false/null/undefined 跳过；普通属性值做实体转义
//     - 属性名限 HTML/SVG 合法字符；href/src/action 等 URL 属性拒绝可执行协议
//     - 事件属性（onXxx）默认一律报错，避免"看起来渲染了其实没绑事件"或字符串注入；
//       需要静态产物时传 { eventHandlers: 'omit' } 显式丢弃，交互改由客户端按组件输出的 data-* 钩子做事件委托
//       （Table 已输出 data-sort-field / data-row-key / data-row-select / data-page-action 等）
//     - 文本子节点做实体转义；script/style 属原始文本元素，仅可信静态内容可显式传 { allowRawText: true }
//     - 空元素（void）不得带子节点；输出按属性插入序确定性生成，可做快照比对
export const SERIALIZE_PROTOCOL = '01-html-serialize-v1';

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);
const RAW_TEXT_TAGS = new Set(['script', 'style']);
const ATTR_NAME_RE = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;
const TAG_NAME_RE = /^[A-Za-z][A-Za-z0-9:-]*$/;
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'cite', 'data', 'poster', 'background', 'xlink:href']);
const DANGEROUS_URL_RE = /^(?:javascript|vbscript)\s*:|^data:(?:text\/html|application\/xhtml\+xml)/i;

const ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
}

/** 校验 URL 属性：剥离控制字符与空白后拒绝可执行协议（防止 java\nscript: 绕过） */
export function assertSafeUrl(attr, value) {
  const normalized = String(value ?? '').replace(/[\u0000-\u001F\u007F\s]+/g, '').toLowerCase();
  if (DANGEROUS_URL_RE.test(normalized)) {
    throw new Error(`renderToHtml 拒绝危险 URL 属性 ${attr}：不允许可执行协议（javascript:/vbscript:/data:text/html）`);
  }
  return value;
}

const kebab = (name) => name.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);

function styleText(style) {
  if (typeof style === 'string') return style;
  return Object.entries(style ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${kebab(k)}:${v}`)
    .join(';');
}

function propsText(props = {}, options = {}) {
  const parts = [];
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    const key = rawKey === 'className' ? 'class' : rawKey;
    if (!ATTR_NAME_RE.test(key)) throw new Error(`renderToHtml 拒绝非法属性名：${key}`);
    if (/^on[A-Za-z]/.test(key)) {
      if (options.eventHandlers === 'omit') continue;
      throw new Error(`renderToHtml 不支持事件属性 ${key}：静态字符串渲染请在渲染层用 data-* 约定事件，由客户端脚本接管；确需丢弃请传 { eventHandlers: 'omit' }`);
    }
    if (key === 'style') {
      const text = styleText(value);
      if (text) parts.push(`style="${escapeHtml(text)}"`);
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

function childrenText(children, raw, options) {
  if (children === undefined || children === null || children === false) return '';
  if (Array.isArray(children)) return children.map((c) => childrenText(c, raw, options)).join('');
  if (typeof children !== 'object') return raw ? String(children) : escapeHtml(children);
  return renderVNode(children, raw, options);
}

function renderVNode(node, raw = false, options = {}) {
  if (node === undefined || node === null || node === false) return '';
  if (typeof node !== 'object') return raw ? String(node) : escapeHtml(node);
  const { tag, props, children } = node;
  if (tag === '#fragment' || tag === '#portal') return childrenText(children, raw, options);
  if (typeof tag !== 'string' || !TAG_NAME_RE.test(tag)) throw new Error('renderToHtml 收到非法 VNode：缺 tag 或 tag 非法');
  if (RAW_TEXT_TAGS.has(tag) && options.allowRawText !== true
    && children !== undefined && children !== null && children !== '') {
    throw new Error(`renderToHtml 拒绝 <${tag}> 原始文本子节点：仅可信静态内容可传 { allowRawText: true }`);
  }
  const text = childrenText(children, raw || RAW_TEXT_TAGS.has(tag), options);
  if (VOID_TAGS.has(tag)) {
    if (text) throw new Error(`renderToHtml：空元素 <${tag}> 不得带子节点`);
    return `<${tag}${propsText(props, options)}>`;
  }
  return `<${tag}${propsText(props, options)}>${text}</${tag}>`;
}

/**
 * 把一个 VNode（或 VNode 数组、字符串）序列化为 HTML 字符串。
 * @param {object|string|Array} node
 * @param {{ eventHandlers?: 'error'|'omit', allowRawText?: boolean }} [options]
 *   默认 eventHandlers='error'（带事件属性直接报错）、allowRawText=false（原始文本需可信声明）
 */
export function renderToHtml(node, options = {}) {
  return renderVNode(node, false, options);
}
