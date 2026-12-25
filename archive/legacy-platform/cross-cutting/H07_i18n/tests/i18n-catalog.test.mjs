import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { deriveI18nCatalog, resolveLocale, diffCatalogs, createI18nRuntime } from '#h07';

test('S31 H07 多语言目录：契约/菜单/通知/打印派生、语言回退、缺键差异与运行时切换', () => {
  const c = defineResourceContract({ name: 'orders', title: '订单', fields: [
    { name: 'code', label: '单号', type: 'string' },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid'] },
  ] });
  const cat = deriveI18nCatalog({ contracts: [c], menus: [{ id: 'orders-menu', title: '订单管理', titleEn: 'Orders' }], notifications: { paid: '订单已收款' }, prints: { invoice: '销售单' } });
  assert.ok(cat.supportedLocales.includes('zh-CN') && cat.supportedLocales.includes('en'));
  assert.equal(cat.catalogs['zh-CN']['field.orders.code'], '单号');
  assert.equal(cat.catalogs.en['menu.orders-menu'], 'Orders');
  assert.equal(cat.catalogs['zh-CN']['enum.orders.status.paid'], 'paid');
  assert.ok(cat.keys.includes('action.orders.list') && cat.keys.includes('notify.paid') && cat.keys.includes('print.invoice'));
  assert.equal(resolveLocale('en-US', cat.supportedLocales, 'zh-CN'), 'en');
  assert.equal(resolveLocale('fr-FR', cat.supportedLocales, 'zh-CN'), 'zh-CN');
  const diffs = diffCatalogs(cat.catalogs);
  assert.equal(diffs.en.ok, true);
  assert.equal(diffCatalogs({ 'zh-CN': { a: '1', b: '2' }, en: { a: '1' } }).en.ok, false);
  const rt = createI18nRuntime({ catalogs: cat.catalogs, fallback: 'zh-CN' });
  assert.equal(rt.t('field.orders.code'), '单号');
  rt.setLocale('en-US');
  assert.equal(rt.locale, 'en');
  assert.equal(rt.t('field.orders.code'), 'code');
  assert.equal(rt.t('common.loading'), 'Loading');
  rt.setLocale('zh-CN');
  assert.equal(rt.t('menu.orders-menu', { locale: 'en' }), 'Orders');
});
