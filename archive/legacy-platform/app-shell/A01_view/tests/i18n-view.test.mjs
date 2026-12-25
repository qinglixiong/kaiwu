import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLocaleSwitcher, renderResponsivePage, renderAiAssistantPanel, renderOfflineBanner, viewportOf, layoutClassOf, VIEWPORTS, MOBILE_NAV_SLOTS } from '#a01';

test('S31 A01 多语言/响应式/AI 助手/离线提示投影：转义、类名与槽位', () => {
  const i18n = { t: (k, o = {}) => ({ 'field.orders.code': o.locale === 'en' ? 'code' : '单号', 'common.empty': '暂无数据', 'ai.approvalRequired': '该 AI 写操作需要人工审批后执行', 'common.offline': '离线中' }[k] ?? k) };
  const sw = renderLocaleSwitcher({ locales: ['zh-CN', 'en'], current: 'en', i18n });
  assert.ok(sw.includes('data-locale="en"') && sw.includes('aria-pressed="true"'));
  const page = renderResponsivePage({ title: '<b>订单</b>', columns: [{ name: 'code', label: '单号', labelKey: 'field.orders.code' }], rows: [{ code: '<script>' }], i18n, locale: 'en' });
  assert.ok(page.includes('data-responsive="true"'));
  assert.ok(page.includes('kw-desktop-only') && page.includes('kw-mobile-only'));
  assert.ok(page.includes('kw-card-list') && page.includes('&lt;script&gt;'));
  assert.ok(!page.includes('<script>'));
  const empty = renderResponsivePage({ columns: [{ name: 'code', label: '单号' }], rows: [], i18n });
  assert.ok(empty.includes('暂无数据'));
  const panel = renderAiAssistantPanel({ tools: [{ name: 'orders_add', description: '新增订单', requiresApproval: true }], approvals: [{ id: 'a1', tool: 'orders_update', status: 'pending' }], diff: [{ field: 'amount', before: 1, after: 2 }], pending: true, i18n });
  assert.ok(panel.includes('data-slot="ai-assistant"') && panel.includes('data-notice="approval-required"') && panel.includes('data-approval-id="a1"') && panel.includes('kw-diff'));
  assert.equal(renderOfflineBanner({ online: true, pendingCount: 0, conflicts: 0 }), '');
  const banner = renderOfflineBanner({ online: false, pendingCount: 2, conflicts: 1, i18n });
  assert.ok(banner.includes('data-slot="offline-banner"') && banner.includes('data-pending="2"') && banner.includes('data-conflicts="1"'));
  assert.equal(viewportOf(375), 'mobile');
  assert.equal(viewportOf(800), 'tablet');
  assert.equal(viewportOf(1440), 'desktop');
  assert.ok(layoutClassOf(375).includes('kw-viewport-mobile'));
  assert.equal(VIEWPORTS.length, 3);
  assert.equal(MOBILE_NAV_SLOTS.length, 4);
});
