import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactTabsBinding } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

describe('tabs React 官方绑定（注入宿主 API，直接渲染 React 元素）', () => {
  it('缺少 tabsKey 或空 items 时明确拒绝', async () => {
    const { createReactTabsBinding: create } = await import('../src/bindings/react.ts');
    const React = { createElement: () => null, useRef: () => ({ current: null }), useState: () => [0, () => {}] };
    const Tabs = create(React as never);
    assert.throws(() => Tabs({ tabsKey: '', items: [], ariaLabel: 'x' }), /tabsKey/);
    assert.throws(() => Tabs({ tabsKey: 'x', items: [], ariaLabel: 'x' }), /至少需要一个页签项/);
  });
});

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

function copyAsset(target: string): void {
  for (const section of ['src', 'appearance']) {
    const sourceDir = path.join(PKG, section);
    for (const abs of listFiles(sourceDir)) {
      const dest = path.join(target, section, path.relative(sourceDir, abs));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(abs, dest);
    }
  }
  for (const file of ['contract.d.ts', 'manifest.json', 'version.json', '.capability.json', 'README.md']) {
    const source = path.join(PKG, file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(target, file));
  }
}

async function launchBrowser(): Promise<import('playwright').Browser | null> {
  try {
    const playwright = await import('playwright');
    const executablePath = process.env['KAIWU_CHROME_PATH'];
    const optionsList: Array<Record<string, unknown>> = executablePath ? [{ executablePath }] : [];
    optionsList.push({}, { channel: 'chrome' });
    for (const options of optionsList) {
      try { return await playwright.chromium.launch(options as never); } catch { /* 尝试下一档 */ }
    }
  } catch { return null; }
  return null;
}

describe('tabs React 宿主交互：选择、键盘、网格快选与 SSR hydration', () => {
  it('复制资产到独立 React 消费者，在真实浏览器验证交互与 hydration', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-tabs-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'tabs');
      copyAsset(assetDir);
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'tabs-react-consumer', private: true, type: 'module',
        peerDependencies: { react: '>=19', 'react-dom': '>=19' },
      }, null, 2) + '\n');
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      fs.writeFileSync(path.join(temp, 'app.ts'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createReactTabsBinding } from './assets/tabs/src/bindings/react.ts';",
        "const Tabs = createReactTabsBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "const items = [{ id: 'a', label: '概览', count: 3 }, { id: 'b', label: '组件' }, { id: 'c', label: '主题', disabled: false }, { id: 'd', label: '停用项', disabled: true }];",
        "function App() {",
        "  const [value, setValue] = React.useState('a');",
        "  const [log, setLog] = React.useState('');",
        "  return React.createElement('div', null,",
        "    React.createElement(Tabs, { tabsKey: 'demo', items, value, ariaLabel: '示例页签',",
        "      onChange: (next) => { setValue(next); setLog('change:' + next); } }),",
        "    React.createElement(Tabs, { tabsKey: 'row', items: [{ id: 'a', label: '已打开' }, { id: 'b', label: '待处理' }], ariaLabel: '行内页签', disablePicker: true, inline: true, onReselect: (key) => setLog('reselect:' + key) }),",
        "    React.createElement('output', { id: 'log' }, log));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactTabsBinding } from './assets/tabs/src/bindings/react.ts';",
        "const Tabs = createReactTabsBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "export function render() { return renderToString(React.createElement(Tabs, { tabsKey: 'ssr', items: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], ariaLabel: '服务端页签' })); }",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactTabsBinding } from './assets/tabs/src/bindings/react.ts';",
        "const Tabs = createReactTabsBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "hydrateRoot(document.getElementById('root')!, React.createElement(Tabs, { tabsKey: 'ssr', items: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], ariaLabel: '服务端页签' }));",
      ].join('\n') + '\n');

      const buildOptions = {
        absWorkingDir: temp, bundle: true, platform: 'browser', format: 'iife', target: 'chrome120',
        write: false, logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' },
      } as const;
      const appBuilt = await esbuild.build({ ...buildOptions, entryPoints: ['app.ts'] });
      const hydrateBuilt = await esbuild.build({ ...buildOptions, entryPoints: ['hydrate.ts'] });
      const appJs = appBuilt.outputFiles[0]?.text ?? '';
      const hydrateJs = hydrateBuilt.outputFiles[0]?.text ?? '';

      const ssrBuilt = await esbuild.build({
        absWorkingDir: temp, entryPoints: ['ssr.ts'], bundle: true, packages: 'external',
        platform: 'node', format: 'esm', target: 'node26', write: false, logLevel: 'silent',
        define: { 'process.env.NODE_ENV': '"production"' },
      });
      const ssrFile = path.join(temp, 'ssr-bundle.mjs');
      fs.writeFileSync(ssrFile, ssrBuilt.outputFiles[0]?.text ?? '');
      const ssrModule = await import(pathToFileURL(ssrFile).href + `?t=${Date.now()}`);
      const ssrHtml = ssrModule.render() as string;
      assert.match(ssrHtml, /role="tablist"/);
      assert.match(ssrHtml, /aria-selected="true"/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 tabs React 绑定');
        t.skip('本机没有可用 Chromium/Chrome，跳过浏览器验收');
        return;
      }
      try {
        const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, locale: 'zh-CN' });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
        const css = fs.readFileSync(path.join(assetDir, 'appearance', 'look.css'), 'utf8');

        const appFile = path.join(temp, 'app.html');
        fs.writeFileSync(appFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script>${appJs}</script></body></html>`);
        await page.goto(pathToFileURL(appFile).href);
        await page.waitForSelector('[data-kw-tabs="demo"] [role="tab"]', { timeout: 5000 });
        assert.equal(await page.getAttribute('[data-kw-tabs="demo"] [data-kw-tabs-value="a"]', 'aria-selected'), 'true');
        await page.click('[data-kw-tabs="demo"] [data-kw-tabs-value="b"]');
        assert.equal(await page.getAttribute('[data-kw-tabs="demo"] [data-kw-tabs-value="b"]', 'aria-selected'), 'true');
        assert.equal(await page.textContent('#log'), 'change:b');
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.getAttribute('[data-kw-tabs="demo"] [data-kw-tabs-value="c"]', 'aria-selected'), 'true');
        assert.equal(await page.textContent('#log'), 'change:c');
        await page.click('[data-kw-tabs="demo"] .kw-tabs__grid');
        await page.waitForSelector('[data-kw-tabs="demo"] .kw-tabs__popover', { timeout: 5000 });
        await page.click('[data-kw-tabs="demo"] [data-kw-tabs-pick="a"]');
        assert.equal(await page.getAttribute('[data-kw-tabs="demo"] [data-kw-tabs-value="a"]', 'aria-selected'), 'true');
        assert.equal(await page.locator('[data-kw-tabs="demo"] .kw-tabs__popover').count(), 0);
        await page.click('[data-kw-tabs="row"] [data-kw-tabs-value="a"]');
        assert.equal(await page.textContent('#log'), 'reselect:row');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('[data-kw-tabs="ssr"] [role="tab"]', { timeout: 5000 });
        await page.waitForTimeout(200);
        await page.click('[data-kw-tabs="ssr"] [data-kw-tabs-value="b"]');
        await page.waitForFunction(() => document.querySelector('[data-kw-tabs="ssr"] [data-kw-tabs-value="b"]')?.getAttribute('aria-selected') === 'true', undefined, { timeout: 5000 });
        assert.deepEqual(errors, [], errors.join(' | '));
        await context.close();
      } finally {
        await browser.close().catch(() => {});
      }
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});