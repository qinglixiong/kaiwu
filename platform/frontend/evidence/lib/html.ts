/**
 * 体验证据页的 HTML 组装：VNode 序列化 + 页面骨架。
 * 只服务于本地/CI 的浏览器证据脚本，不是产品运行时能力。
 */
export interface DemoVNode {
  tag: string;
  props?: Record<string, unknown>;
  children?: Array<DemoVNode | string | number | null | undefined | false>;
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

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
      out.push(`style="${escapeHtml(Object.entries(raw as Record<string, unknown>).map(([k, v]) => `${k}:${String(v)}`).join(';'))}"`);
      continue;
    }
    out.push(`${name}="${escapeHtml(String(raw))}"`);
  }
  return out.length ? ' ' + out.join(' ') : '';
}

/** 把组件产出的 VNode 或纯文本渲染为 HTML 字符串（事件属性丢弃，骨架与语义保留）。 */
export function renderHtml(node: DemoVNode | string | number | null | undefined | false): string {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(String(node));
  const { tag, props = {}, children = [] } = node;
  const body = children.map((child) => renderHtml(child as DemoVNode)).join('');
  if (tag === '#fragment' || tag === '#portal') return body;
  if (VOID_TAGS.has(tag)) return `<${tag}${renderProps(props)}>`;
  return `<${tag}${renderProps(props)}>${body}</${tag}>`;
}

export function page(options: { title: string; css: string[]; body: string; script?: string }): string {
  const style = options.css.filter(Boolean).join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
<style>${style}</style>
</head>
<body>
${options.body}
${options.script ? `<script type="module">${options.script}</script>` : ''}
</body>
</html>`;
}
