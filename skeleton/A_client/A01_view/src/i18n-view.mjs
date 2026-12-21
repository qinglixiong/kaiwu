/** A01 视图层 · 多语言与响应式/AI 助手投影（S31，只输出 HTML 字符串，转义全部动态值）。 */
import { escapeHtml } from './crud-view.mjs';

export function renderLocaleSwitcher({ locales = [], current = 'zh-CN', i18n = null } = {}) {
  const items = locales.map((loc) => {
    const active = loc === current;
    const label = i18n ? i18n.t(`locale.${loc}`, { locale: loc }) : loc;
    const text = label === `locale.${loc}` ? loc : label;
    return `<button type="button" class="kw-locale-option${active ? ' is-active' : ''}" data-action="switch-locale" data-locale="${escapeHtml(loc)}" aria-pressed="${active}">${escapeHtml(text)}</button>`;
  }).join('');
  return `<div class="kw-locale-switcher" role="group" aria-label="language">${items}</div>`;
}

/** 响应式页面：桌面表格 + 移动卡片共用同一数据，仅用 CSS class 不写内联样式/像素。 */
export function renderResponsivePage({ title = '', columns = [], rows = [], actions = [], i18n = null, locale = null, mode = 'auto' } = {}) {
  const t = (k, fallback) => { if (!i18n) return fallback ?? k; const v = i18n.t(k, locale ? { locale } : {}); return v === k ? (fallback ?? k) : v; };
  const actionHtml = actions.map((a) => `<button type="button" class="kw-btn" data-action="${escapeHtml(a.id ?? a.action ?? '')}"${a.permission ? ` data-permission="${escapeHtml(a.permission)}"` : ''}>${escapeHtml(a.title ?? a.id ?? '')}</button>`).join('');
  const head = columns.map((c) => `<th>${escapeHtml(t(c.labelKey ?? c.label ?? c.name, c.label ?? c.name))}</th>`).join('');
  const body = rows.map((r) => `<tr>${columns.map((c) => `<td data-field="${escapeHtml(c.name)}">${escapeHtml(r?.[c.name] ?? '')}</td>`).join('')}</tr>`).join('');
  const cards = rows.map((r) => `<article class="kw-card">${columns.map((c) => `<div class="kw-card-row"><span class="kw-card-label">${escapeHtml(t(c.labelKey ?? c.label ?? c.name, c.label ?? c.name))}</span><span class="kw-card-value" data-field="${escapeHtml(c.name)}">${escapeHtml(r?.[c.name] ?? '')}</span></div>`).join('')}</article>`).join('');
  return `<section class="kw-responsive-page" data-responsive="true" data-mode="${escapeHtml(mode)}">`
    + `<header class="kw-page-header"><h1>${escapeHtml(title)}</h1><div class="kw-page-actions">${actionHtml}</div></header>`
    + `<div class="kw-desktop-only"><table class="kw-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`
    + `<div class="kw-mobile-only kw-card-list">${cards || `<p class="kw-empty">${escapeHtml(t('common.empty', '暂无数据'))}</p>`}</div>`
    + '</section>';
}

export function renderAiAssistantPanel({ tools = [], approvals = [], diff = [], pending = null, i18n = null, locale = null } = {}) {
  const t = (k, fallback) => { if (!i18n) return fallback ?? k; const v = i18n.t(k, locale ? { locale } : {}); return v === k ? (fallback ?? k) : v; };
  const toolItems = tools.map((x) => `<li data-tool="${escapeHtml(x.name)}"${x.requiresApproval ? ' data-requires-approval="true"' : ''}>${escapeHtml(x.description ?? x.name)}</li>`).join('');
  const approvalItems = approvals.map((a) => `<li data-approval="${escapeHtml(a.id)}" data-status="${escapeHtml(a.status)}">${escapeHtml(a.tool)} <button type="button" class="kw-btn" data-action="approve-ai" data-approval-id="${escapeHtml(a.id)}">${escapeHtml(t('common.confirm', '确认'))}</button></li>`).join('');
  const diffRows = diff.map((d) => `<tr data-field="${escapeHtml(d.field)}"><td>${escapeHtml(d.field)}</td><td>${escapeHtml(d.before ?? '')}</td><td>${escapeHtml(d.after ?? '')}</td></tr>`).join('');
  const banner = pending ? `<p class="kw-notice" data-notice="approval-required">${escapeHtml(t('ai.approvalRequired', '该 AI 写操作需要人工审批后执行'))}</p>` : '';
  return `<aside class="kw-ai-assistant" data-slot="ai-assistant">`
    + `<div class="kw-slot" data-slot="approval-tray">${banner}${approvalItems ? `<ul class="kw-approval-list">${approvalItems}</ul>` : ''}</div>`
    + `<ul class="kw-tool-list">${toolItems}</ul>`
    + (diffRows ? `<table class="kw-diff"><thead><tr><th>field</th><th>${escapeHtml(t('ai.dryRun', '预览'))}</th><th></th></tr></thead><tbody>${diffRows}</tbody></table>` : '')
    + '</aside>';
}

export function renderOfflineBanner({ online = true, pendingCount = 0, conflicts = 0, i18n = null, locale = null } = {}) {
  if (online && pendingCount === 0 && conflicts === 0) return '';
  const t = (k, fallback) => { if (!i18n) return fallback ?? k; const v = i18n.t(k, locale ? { locale } : {}); return v === k ? (fallback ?? k) : v; };
  const msg = online ? t('common.offline', '离线变更待同步') : t('common.offline', '当前离线，变更将在恢复网络后同步');
  return `<div class="kw-offline-banner" data-slot="offline-banner" data-online="${online}" data-pending="${Number(pendingCount) || 0}" data-conflicts="${Number(conflicts) || 0}"><span>${escapeHtml(msg)}</span>${conflicts ? `<span class="kw-badge">${escapeHtml(t('offline.conflict', '存在冲突'))} (${Number(conflicts)})</span>` : ''}</div>`;
}
