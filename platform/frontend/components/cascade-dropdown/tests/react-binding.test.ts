import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactCascadeDropdownBinding } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

describe('cascade-dropdown React 官方绑定（注入宿主 API，直接渲染触发器与候选列）', () => {
  it('缺少 key 或空 levels 时明确拒绝', () => {
    const React = { createElement: () => null, useRef: () => ({ current: null }), useState: () => [0, () => {}] };
    const Dropdown = createReactCascadeDropdownBinding(React as never);
    assert.throws(() => Dropdown({ dropdownKey: '', ariaLabel: 'x', levels: [], browse: [], open: [] }), /key/);
    assert.throws(() => Dropdown({ dropdownKey: 'x', ariaLabel: 'x', levels: [], browse: [], open: [] }), /至少需要一级/);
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

const DATA = {
  key: 'cascade',
  ariaLabel: '展开资产定位下拉',
  levels: [
    { id: 'module', ariaLabel: '模块', options: [{ id: 'A', label: '模块A' }, { id: 'B', label: '模块B' }] },
    {
      id: 'feature',
      ariaLabel: '功能',
      options: [],
      transitions: {
        A: [{ id: 'a1', label: '功能A1' }, { id: 'a2', label: '功能A2' }],
        B: [{ id: 'b1', label: '功能B1' }],
      },
    },
  ],
  browse: ['A', 'a1'],
  open: ['A', 'a1'],
};

describe('cascade-dropdown React 宿主交互：三态、悬停预览、确认与 SSR hydration', () => {
  it('复制资产到独立 React 消费者，在真实浏览器验证交互与 hydration', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cdrop-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'cascade-dropdown');
      copyAsset(assetDir);
      const primitivesSource = path.join(ROOT, 'platform', 'frontend', 'primitives', 'trigger-contract');
      const primitivesTarget = path.join(temp, 'primitives', 'trigger-contract');
      for (const abs of listFiles(primitivesSource)) {
        const dest = path.join(primitivesTarget, path.relative(primitivesSource, abs));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(abs, dest);
      }
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'cdrop-react-consumer', private: true, type: 'module',
        peerDependencies: { react: '>=19', 'react-dom': '>=19' },
      }, null, 2) + '\n');
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      const dataLiteral = JSON.stringify(DATA);
      fs.writeFileSync(path.join(temp, 'app.ts'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createReactCascadeDropdownBinding } from './assets/cascade-dropdown/src/bindings/react.ts';",
        "const CascadeDropdown = createReactCascadeDropdownBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        `const data = ${dataLiteral};`,
        "function App() {",
        "  const [log, setLog] = React.useState('');",
        "  return React.createElement('div', { id: 'stage', style: { minHeight: '400px', padding: '24px' } },",
        "    React.createElement(CascadeDropdown, { dropdownKey: data.key, ariaLabel: data.ariaLabel, levels: data.levels, browse: data.browse, open: data.open,",
        "      onSelect: (level, value) => setLog('select:' + level + ':' + value),",
        "      onBrowse: (browse) => setLog('browse:' + browse.join(',')) }),",
        "    React.createElement('button', { id: 'outside', type: 'button' }, '外部'),",
        "    React.createElement('output', { id: 'log' }, log));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactCascadeDropdownBinding } from './assets/cascade-dropdown/src/bindings/react.ts';",
        "const CascadeDropdown = createReactCascadeDropdownBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        `const data = ${dataLiteral};`,
        "export function render() { return renderToString(React.createElement(CascadeDropdown, { dropdownKey: data.key, ariaLabel: data.ariaLabel, levels: data.levels, browse: data.browse, open: data.open })); }",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactCascadeDropdownBinding } from './assets/cascade-dropdown/src/bindings/react.ts';",
        "const CascadeDropdown = createReactCascadeDropdownBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        `const data = ${dataLiteral};`,
        "hydrateRoot(document.getElementById('root')!, React.createElement(CascadeDropdown, { dropdownKey: data.key, ariaLabel: data.ariaLabel, levels: data.levels, browse: data.browse, open: data.open }));",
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
      assert.match(ssrHtml, /data-kw-cdrop="cascade"/);
      assert.match(ssrHtml, /aria-expanded="false"/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 cascade-dropdown React 绑定');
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
        await page.waitForSelector('[data-kw-cdrop-trigger="cascade"]', { timeout: 5000 });
        await page.click('[data-kw-cdrop-trigger="cascade"]');
        await page.waitForSelector('.kw-cdrop:not([hidden])', { timeout: 5000 });
        assert.equal(await page.getAttribute('[data-kw-cdrop-trigger="cascade"]', 'aria-expanded'), 'true');
        assert.equal(await page.locator('.kw-cdrop__col').count(), 2);
        assert.match(await page.textContent('.kw-cdrop__col[data-kw-cdrop-col="1"]') ?? '', /功能A1/);
        await page.hover('.kw-cdrop__item[data-kw-cdrop-level="0"][data-kw-cdrop-value="B"]');
        await page.waitForFunction(() => /功能B1/.test(document.querySelector('.kw-cdrop__col[data-kw-cdrop-col="1"]')?.textContent || ''), undefined, { timeout: 5000 });
        assert.equal(await page.textContent('#log'), 'browse:B,b1');
        await page.click('.kw-cdrop__item[data-kw-cdrop-level="1"][data-kw-cdrop-value="b1"]');
        await page.waitForSelector('.kw-cdrop[hidden]', { state: 'attached', timeout: 5000 });
        assert.equal(await page.textContent('#log'), 'select:1:b1');
        await page.click('[data-kw-cdrop-trigger="cascade"]');
        await page.waitForSelector('.kw-cdrop:not([hidden])', { timeout: 5000 });
        await page.keyboard.press('Escape');
        await page.waitForSelector('.kw-cdrop[hidden]', { state: 'attached', timeout: 5000 });
        await page.click('[data-kw-cdrop-trigger="cascade"]');
        await page.waitForSelector('.kw-cdrop:not([hidden])', { timeout: 5000 });
        await page.click('#outside');
        await page.waitForSelector('.kw-cdrop[hidden]', { state: 'attached', timeout: 5000 });
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('[data-kw-cdrop-trigger="cascade"]', { timeout: 5000 });
        await page.waitForTimeout(250);
        await page.click('[data-kw-cdrop-trigger="cascade"]');
        await page.waitForSelector('.kw-cdrop:not([hidden])', { timeout: 5000 });
        assert.equal(await page.locator('.kw-cdrop__col').count(), 2);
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