/** H07 国际化单测：回退链/复数/插值/缺键/Intl 格式。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from '../src/index.mjs';

const catalogs = {
  'zh-CN': { 'cart.title': '购物车（{n}）' },
  zh: { 'cart.title': '购物车', 'item.one': '{n} 件', 'item.other': '{n} 件' },
  en: { 'cart.title': 'Cart', 'item.one': '{n} item', 'item.other': '{n} items', 'only.en': 'EN only' },
};

test('locale 回退链 zh-CN→zh→en', () => {
  const i = createI18n({ catalogs });
  assert.deepEqual(i.chain('zh-CN'), ['zh-CN', 'zh', 'en']);
  assert.equal(i.t('only.en', { locale: 'zh-CN' }), 'EN only');
  assert.equal(i.t('cart.title', { locale: 'zh-CN', vars: { n: 3 } }), '购物车（3）');
});

test('复数类别由 Intl.PluralRules 决定（en one/other，zh other）', () => {
  const i = createI18n({ catalogs });
  assert.equal(i.t('item', { locale: 'en', count: 1, vars: { n: 1 } }), '1 item');
  assert.equal(i.t('item', { locale: 'en', count: 5, vars: { n: 5 } }), '5 items');
  assert.equal(i.t('item', { locale: 'zh', count: 1, vars: { n: 1 } }), '1 件');
});

test('插值缺变量保留占位符，不抛错', () => {
  const i = createI18n({ catalogs });
  assert.equal(i.t('cart.title', { locale: 'zh-CN' }), '购物车（{n}）');
});

test('缺键返回键名并上报', () => {
  const missing = [];
  const i = createI18n({ catalogs, onMissing: (e) => missing.push(e) });
  assert.equal(i.t('nope', { locale: 'zh-CN' }), 'nope');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].key, 'nope');
});

test('Intl 数字/日期格式稳定', () => {
  const i = createI18n({ catalogs });
  assert.equal(i.formatNumber(1234567.89, 'en', { maximumFractionDigits: 2 }), '1,234,567.89');
  const d = new Date(Date.UTC(2026, 11, 20));
  assert.match(i.formatDate(d, 'en', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }), /12\/20\/2026/);
});