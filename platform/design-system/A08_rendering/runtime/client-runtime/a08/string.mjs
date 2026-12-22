// A08 渲染与平台绑定层 · 服务端字符串宿主（SSR）
// 与 dom.mjs 消费同一份 A01 VNode：服务端首屏直出 HTML，无构建、可被手机与分享链接直接打开。
// 纯函数：不读全局 DOM，不做事件绑定（事件属性 SSR 期跳过；交互走表单/请求或客户端宿主接管）。

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function attrValue(k, v) {
  if (v === undefined || v === null || v === false) return '';
  if (k === 'style' && typeof v === 'object') {
    const css = Object.entries(v).map(([a, b]) => `${a}:${b}`).join(';');
    return ` style="${escapeHtml(css)}"`;
  }
  if (v === true) return ` ${k}`;
  return ` ${k}="${escapeHtml(v)}"`;
}

export function renderVNodeToString(vnode) {
  if (vnode === null || vnode === undefined || vnode === false) return '';
  if (Array.isArray(vnode)) return vnode.map(renderVNodeToString).join('');
  if (typeof vnode === 'string' || typeof vnode === 'number') return escapeHtml(vnode);
  if (typeof vnode !== 'object') return escapeHtml(String(vnode));
  const tag = vnode.tag;
  if (!tag) return '';
  if (tag === '#fragment' || tag === '#portal') return (vnode.children ?? []).map(renderVNodeToString).join('');
  if (tag === '#raw') return String(vnode.props?.html ?? '');
  let attrs = '';
  for (const [k, v] of Object.entries(vnode.props ?? {})) {
    if (k === 'children' || k === 'key' || k === 'ref') continue;
    if (k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90) continue;
    if (k === 'value') { attrs += ` value="${escapeHtml(v ?? '')}"`; continue; }
    if (k === 'checked') { if (v) attrs += ' checked'; continue; }
    if (k === 'selected') { if (v) attrs += ' selected'; continue; }
    if (k === 'disabled') { if (v) attrs += ' disabled'; continue; }
    if (k === 'hidden') { if (v) attrs += ' hidden'; continue; }
    if (k === 'className') { attrs += attrValue('class', v); continue; }
    if (k === 'htmlFor') { attrs += attrValue('for', v); continue; }
    attrs += attrValue(k, v);
  }
  const open = `<${tag}${attrs}>`;
  if (VOID_TAGS.has(tag)) return open;
  const children = (vnode.children ?? []).map(renderVNodeToString).join('');
  return `${open}${children}</${tag}>`;
}
