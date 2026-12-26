/** HTML 转义与通用片段：无依赖，供应用骨架与业务模块渲染使用。 */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

export function badge(text: string, tone: 'ok' | 'warn' | 'danger' | 'neutral' = 'neutral'): string {
  return `<span class="kw-badge kw-badge--${tone}">${esc(text)}</span>`;
}

export function emptyState(message: string, actionHtml = ''): string {
  return `<div class="kw-empty"><p>${esc(message)}</p>${actionHtml}</div>`;
}

export function pageHead(title: string, subtitle: string, actionsHtml = ''): string {
  return `<div class="kw-page-head"><h1>${esc(title)}</h1><span class="kw-sub">${esc(subtitle)}</span>${actionsHtml ? `<div class="kw-actions">${actionsHtml}</div>` : ''}</div>`;
}
