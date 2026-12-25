// C05 宿主局部导航协议与首帧性能测试：X-Kaiwu-Partial 片段响应、静态资源协商缓存、三壳脚本语法与首帧变量。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../../../../shell.config.mjs';
import { createAppHost, CLIENT_JS } from '#c05';
import { createHostFixture } from './helpers/host-fixture.mjs';
import {
  buildShellPartialNavigationScript,
  buildShellBootScript,
} from '../../../design-system/A10_design_system/shells/shared/partial-navigation.mjs';
import { buildConsoleShellClientScript, CONSOLE_SHELL_CONSTANTS } from '../../../design-system/A10_design_system/shells/console/src/client-adapter.mjs';
import { buildRetieheShellClientScript } from '../../../design-system/A10_design_system/shells/retiehe/src/client-adapter.mjs';
import { buildCooladminShellClientScript } from '../../../design-system/A10_design_system/shells/cooladmin/src/client-adapter.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function makeBrowser(base) {
  const cookies = new Map();
  async function req(pathname, { method = 'GET', form, headers = {}, redirect = 'manual' } = {}) {
    const h = { ...headers };
    if (cookies.size) h.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let body;
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const res = await fetch(base + pathname, { method, headers: h, body, redirect });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';'); const idx = pair.indexOf('=');
      const k = pair.slice(0, idx).trim(); const v = pair.slice(idx + 1);
      if (v) cookies.set(k, v); else cookies.delete(k);
    }
    const isRedir = [301, 302, 303, 307, 308].includes(res.status);
    const text = redirect === 'manual' && isRedir ? '' : await res.text();
    return { status: res.status, location: res.headers.get('location'), headers: res.headers, text };
  }
  async function login(username, password) {
    const page = await req('/login');
    const token = page.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
    return req('/login', { method: 'POST', form: { _csrf: token, username, password, _next: '/' } });
  }
  return { req, login };
}

test('局部导航脚本：三壳语法合法、协议字段齐备、不重复同步标签栏', () => {
  const scripts = [buildConsoleShellClientScript(), buildRetieheShellClientScript(), buildCooladminShellClientScript(), CLIENT_JS];
  for (const script of scripts) {
    assert.doesNotThrow(() => new Function(script), '壳客户端脚本必须语法合法');
    assert.ok(script.includes('kaiwu-shell-navigation@1'));
    assert.ok(script.includes('X-Kaiwu-Partial'));
  }
  const shared = buildShellPartialNavigationScript({ shell: 'console', root: '.hs-shell', mainSelector: '#hs-main' });
  assert.ok(shared.includes('pushState'));
  assert.ok(shared.includes('popstate'));
  assert.ok(shared.includes('__kaiwuScroll'));
  assert.ok(!shared.includes('__kaiwuTabsSync'), '标签同步只能由 kaiwu:navigate 事件触发一次，禁止脚本直接调用');
  assert.ok(CONSOLE_SHELL_CONSTANTS.cssVars.railBootstrapWidth, 'console 壳必须声明首帧侧栏宽度变量');
});

test('首帧脚本：在任何绘制前恢复主题、密度与折叠侧栏宽度', () => {
  const script = buildShellBootScript({
    themeKey: 'hs.theme', densityKey: 'hs.density', railKey: 'hs.rail.collapsed',
    railVar: CONSOLE_SHELL_CONSTANTS.cssVars.railBootstrapWidth,
    railExpanded: CONSOLE_SHELL_CONSTANTS.railWidthExpanded,
    railCollapsed: CONSOLE_SHELL_CONSTANTS.railWidthCollapsed, mobileBreakpoint: 768,
  });
  assert.doesNotThrow(() => new Function(script));
  const attrs = {}; const vars = {};
  const doc = {
    documentElement: {
      dataset: {},
      style: { colorScheme: '', setProperty: (k, v) => { vars[k] = v; } },
      setAttribute: (k, v) => { attrs[k] = v; },
    },
  };
  const store = { 'hs.theme': 'dark', 'hs.density': 'compact', 'hs.rail.collapsed': '1' };
  const win = { localStorage: { getItem: (k) => store[k] ?? null }, matchMedia: () => ({ matches: false }), innerWidth: 1440 };
  new Function('window', 'document', script)(win, doc);
  assert.equal(attrs['data-theme'], 'dark');
  assert.equal(doc.documentElement.dataset.motion, 'full');
  assert.equal(attrs['data-density'], 'compact');
  assert.equal(vars[CONSOLE_SHELL_CONSTANTS.cssVars.railBootstrapWidth], '0px');
});

test('宿主局部导航与静态资源协商缓存：片段 JSON、Vary、ETag/304、首屏脚本顺序', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-partial-nav-'));
  const fixture = createHostFixture({ id: 'nav-demo', title: '导航演示' });
  t.after(() => fixture.cleanup());
  const app = await createAppHost({
    rootDir, config, profileName: 'dev', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'),
    initialAdminPassword: 'admin123',
    projectsRoot: fixture.projectsRoot,
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  t.after(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const browser = makeBrowser(base);
  const login = await browser.login('admin', 'admin123');
  assert.equal(login.status, 303);

  const full = await browser.req(fixture.pageRoute);
  assert.equal(full.status, 200);
  assert.match(full.headers.get('content-type'), /text\/html/);
  const bootIdx = full.text.indexOf('/assets/boot.js');
  const cssIdx = full.text.indexOf('/assets/app.css');
  assert.ok(bootIdx > 0 && cssIdx > 0 && bootIdx < cssIdx, 'boot.js 必须在 CSS 之前执行');
  assert.match(full.text, /data-shell="console"/);

  const partial = await browser.req(fixture.pageRoute, { headers: { 'x-kaiwu-partial': '1' } });
  assert.equal(partial.status, 200);
  assert.match(partial.headers.get('content-type'), /application\/json/);
  assert.match(partial.headers.get('vary') || '', /X-Kaiwu-Partial/i);
  const data = JSON.parse(partial.text);
  assert.equal(data.protocol, 'kaiwu-shell-navigation@1');
  assert.equal(data.shell, 'console');
  assert.equal(data.projectId, fixture.id);
  assert.equal(data.fallback, false);
  assert.equal(data.pageTitle, fixture.pageTitle);
  assert.ok(data.regions.main.includes('app-page'), '片段主区应来自项目视图模型');
  assert.ok(data.regions.main.includes(fixture.title));

  const asset = await browser.req('/assets/app.js', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control') || '', /must-revalidate/);
  assert.ok(asset.headers.get('etag'), '静态资源必须带 ETag');
  assert.equal(asset.headers.get('content-encoding'), 'gzip');
  const cached = await browser.req('/assets/app.js', { headers: { 'accept-encoding': 'gzip', 'if-none-match': asset.headers.get('etag') } });
  assert.equal(cached.status, 304);
});
