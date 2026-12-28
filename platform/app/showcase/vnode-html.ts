/** 平台预览宿主的 VNode 序列化：把声明式组件（01-vnode-v1）产出的结构节点转成静态 HTML。
 *
 * 只保留结构与语义（class / data-* / aria-* / 文本），事件回调与非结构属性丢弃；
 * 不是组件运行时，也不承担交互——交互行为仍由各组件控制器负责。
 */
export interface StaticVNode {
  tag: string;
  props?: Record<string, unknown>;
  children?: ReadonlyArray<StaticVNode | string | number | null | undefined | false>;
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const FRAGMENT_TAGS = new Set(['#fragment', '#portal']);

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderProps(props: Record<string, unknown> = {}): string {
  const out: string[] = [];
  for (const [key, raw] of Object.entries(props)) {
    if (raw === undefined || raw === null || raw === false) continue;
    if (typeof raw === 'function' || key === 'children') continue;
    const name = key === 'className' ? 'class' : key === 'htmlFor' ? 'for' : key;
    if (raw === true) {
      out.push(name);
      continue;
    }
    if (name === 'style' && typeof raw === 'object') {
      const style = Object.entries(raw as Record<string, unknown>).map(([prop, value]) => `${prop}:${String(value)}`).join(';');
      out.push(`style="${escapeHtml(style)}"`);
      continue;
    }
    out.push(`${name}="${escapeHtml(String(raw))}"`);
  }
  return out.length > 0 ? ` ${out.join(' ')}` : '';
}

export function renderVNode(node: StaticVNode | string | number | null | undefined | false): string {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(String(node));
  const { tag, props = {}, children = [] } = node;
  const body = children.map((child) => renderVNode(child as StaticVNode)).join('');
  if (FRAGMENT_TAGS.has(tag)) return body;
  if (VOID_TAGS.has(tag)) return `<${tag}${renderProps(props)}>`;
  return `<${tag}${renderProps(props)}>${body}</${tag}>`;
}
