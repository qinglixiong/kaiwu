/**
 * 资产样式注册表：注册表是唯一事实源，样式文件不允许"存在但未登记"。
 *
 * 未登记的文件浏览器拿不到（路由只在注册表里），静态导出也不会带它；漏登记只有上线后才发现。
 * 这条测试把"漏登记"变成当场失败，不依赖任何人记得同时改两个地方。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ASSET_ROUTES, ASSET_STYLESHEET_REGISTRY, COMMON_STYLESHEETS, FORM_LAYOUT_STYLESHEETS, layoutStylesheets } from '../../app/assets.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const ASSET_ROOT = path.join(REPO_ROOT, 'platform/frontend');

function cssFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...cssFiles(full));
    else if (entry.name.endsWith('.css')) out.push(full);
  }
  return out;
}

function appearanceCss(): string[] {
  return cssFiles(ASSET_ROOT)
    .map((abs) => path.relative(ASSET_ROOT, abs).split(path.sep).join('/'))
    .filter((rel) => rel.includes('/appearance/'));
}

test('每个资产外观样式都已登记进注册表', () => {
  const registered = new Set(ASSET_STYLESHEET_REGISTRY.map((entry) => entry.file));
  const unregistered = appearanceCss().filter((rel) => !registered.has(rel));
  assert.deepEqual(unregistered, [], `这些样式文件没有登记，浏览器拿不到：\n${unregistered.join('\n')}`);
});

test('注册表指向的文件全部存在，URL 不重复，文件不重复入栈', () => {
  const urls = ASSET_STYLESHEET_REGISTRY.map((entry) => entry.url);
  assert.equal(new Set(urls).size, urls.length, 'URL 必须唯一');
  const files = ASSET_STYLESHEET_REGISTRY.map((entry) => entry.file);
  assert.equal(new Set(files).size, files.length, '同一个文件不应登记两次');
  for (const entry of ASSET_STYLESHEET_REGISTRY) {
    assert.ok(fs.existsSync(path.join(ASSET_ROOT, entry.file)), `注册表指向不存在的文件：${entry.file}`);
    assert.ok(entry.url.startsWith('/assets/') && entry.url.endsWith('.css'), `URL 形态不合约定：${entry.url}`);
  }
  assert.equal(Object.keys(ASSET_ROUTES).length, ASSET_STYLESHEET_REGISTRY.length);
});

test('外壳样式栈只有一份：摆放实现 + 槽位部件，公共在前、无重复、不按形态分派', () => {
  const layoutUrls = new Set(ASSET_STYLESHEET_REGISTRY.filter((entry) => entry.scope !== undefined).map((entry) => entry.url));
  for (const url of COMMON_STYLESHEETS) {
    assert.ok(!layoutUrls.has(url), `公共栈不应含外壳专属样式：${url}`);
  }
  const stack = FORM_LAYOUT_STYLESHEETS;
  for (const url of COMMON_STYLESHEETS) assert.ok(stack.includes(url), `形态栈缺少公共样式 ${url}`);
  // 摆放（partition）与槽位部件（console）两套皮肤都要：少一套就退回一列裸 DOM。
  for (const scope of ['partition', 'console'] as const) {
    const own = ASSET_STYLESHEET_REGISTRY.filter((entry) => entry.scope === scope).map((entry) => entry.url);
    assert.ok(own.length > 0, `注册表里没有 ${scope} 的外壳样式`);
    for (const url of own) assert.ok(stack.includes(url), `形态栈缺少 ${scope} 的 ${url}`);
  }
  assert.equal(new Set(stack).size, stack.length, '形态栈里有重复项');
  // 每个形态 id 取到的都是同一份栈：形态 id 与实现 id 不是同一个命名空间，不能再按名字分派。
  for (const id of ['console', 'topnav', 'rail-content', 'header-tabs-content', 'full-canvas']) {
    assert.deepEqual([...layoutStylesheets(id)], [...stack], `${id} 的样式栈与形态栈不一致`);
  }
});
