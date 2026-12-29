/** HTML 转义与通用片段：无依赖，供应用骨架与业务模块渲染使用。 */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

export type BadgeTone = 'ok' | 'warn' | 'danger' | 'neutral';

/** 徽标结构（01-vnode-v1 形状）：表格单元格等 VNode 场景直接用；字符串场景由 badge() 序列化。 */
export function badgeNode(text: string, tone: BadgeTone = 'neutral'): { tag: 'span'; props: { class: string }; children: string[] } {
  return { tag: 'span', props: { class: `kw-badge kw-badge--${tone}` }, children: [text] };
}

export function badge(text: string, tone: BadgeTone = 'neutral'): string {
  return `<span class="${badgeNode(text, tone).props.class}">${esc(text)}</span>`;
}

export function emptyState(message: string, actionHtml = ''): string {
  return `<div class="kw-empty"><p>${esc(message)}</p>${actionHtml}</div>`;
}

export function pageHead(title: string, subtitle: string, actionsHtml = ''): string {
  return `<div class="kw-page-head"><h1>${esc(title)}</h1><span class="kw-sub">${esc(subtitle)}</span>${actionsHtml ? `<div class="kw-actions">${actionsHtml}</div>` : ''}</div>`;
}
