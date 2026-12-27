// 纯函数：把单个 svg 文本转成 sprite <symbol>，再把若干 symbol 拼成可内联的隐藏 svg。
// 组件统一用 <use href="#icon-name">，宿主必须把用到的 symbol 内联进同一文档，图标才会显示。

/** 从 svg 文本里剥出图形内容，包成 symbol。非 svg 输入返回空串。 */
export function svgToSymbol(name: string, raw: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new TypeError('非法图标名：' + name);
  if (!/<svg\b[^>]*>/i.test(raw)) return '';
  const body = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^[\s\S]*?<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .trim();
  if (!body) return '';
  return `<symbol id="icon-${name}" viewBox="0 0 24 24">${body}</symbol>`;
}

/** 把 symbol 列表拼成隐藏 svg 片段；空列表返回空串。 */
export function spriteMarkup(symbols: readonly string[]): string {
  const body = symbols.filter(Boolean).join('');
  if (!body) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true" data-kaiwu-sprite>${body}</svg>`;
}

/** 从页面 HTML 里收集实际引用到的图标名（#icon-xxx），用于按需内联。 */
export function collectUsedIcons(html: string): string[] {
  const names = new Set<string>();
  for (const match of html.matchAll(/#icon-([a-z0-9]+(?:-[a-z0-9]+)*)/g)) {
    const name = match[1];
    if (name) names.add(name);
  }
  return [...names].sort();
}
