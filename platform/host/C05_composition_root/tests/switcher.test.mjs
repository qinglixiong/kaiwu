/**
 * C05 多壳切换器单测：standalone 任意外壳都注入项目切换入口；当前项目高亮；重复注入幂等。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { projectHref, renderSwitcherHtml, injectSwitcher } from '../src/app/switcher.mjs';

const mounted = [
  { id: 'cockpit', title: '驾驶舱', runtime: 'host', shell: 'console', theme: 'cockpit', defaultRoute: '/cockpit/business/registry/projects', defaultPage: { route: '/cockpit/business/registry/projects' } },
  { id: 'cooladmin', title: 'CoolAdmin 内化版', runtime: 'standalone', entry: '/cooladmin/', shell: 'cooladmin', theme: 'admin-blue' },
];

test('切换器：包含所有项目入口，standalone 用 entry、host 用默认页，当前项高亮', () => {
  const html = renderSwitcherHtml({ mounted, currentId: 'cooladmin' });
  assert.match(html, /id="kaiwu-project-switcher"/);
  assert.match(html, /href="\/cooladmin\/"[^>]*aria-current="page"/);
  assert.match(html, /href="\/cockpit\/business\/registry\/projects"/);
  assert.match(html, /data-shell="cooladmin"/);
  assert.ok(!/data-appearance=/.test(html), '切换器不再输出 data-appearance 属性');
  assert.equal(projectHref(mounted[0]), '/cockpit/business/registry/projects');
});

test('注入：在 </body> 前插入且重复调用不叠加', () => {
  const base = '<!doctype html><html><body><main>独立界面</main></body></html>';
  const once = injectSwitcher(base, { mounted, currentId: 'cooladmin' });
  assert.match(once, /<main>独立界面<\/main><div id="kaiwu-project-switcher"/);
  const twice = injectSwitcher(once, { mounted, currentId: 'cooladmin' });
  assert.equal(twice, once);
});
