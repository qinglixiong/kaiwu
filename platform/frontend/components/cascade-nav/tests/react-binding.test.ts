import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactCascadeNavBinding } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

describe('cascade-nav React Hook 绑定（注入宿主 API）', () => {
  it('缺少 useState 或空 levels 时明确拒绝', () => {
    assert.throws(() => createReactCascadeNavBinding({}) as never, /useState/);
    const useCascadeNav = createReactCascadeNavBinding({ useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}] } as never);
    assert.throws(() => useCascadeNav([]), /至少需要一级声明/);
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
    if (!fs.existsSync(sourceDir)) continue;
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

const LEVELS_SNIPPET = [
  "const levels = [",
  "  { id: 'module', ariaLabel: '模块', action: 'browse', options: () => [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },",
  "  { id: 'feature', ariaLabel: '功能', action: 'open', options: (parent) => parent[0] === 'b' ? [{ id: 'b1', label: 'B1' }, { id: 'b2', label: 'B2' }] : [{ id: 'a1', label: 'A1' }, { id: 'a2', label: 'A2' }] },",
  "];",
].join('\n');

describe('cascade-nav React Hook 交互：浏览与打开分离、诚实路径与 SSR hydration', () => {
  it('复制资产到独立 React 消费者，在真实浏览器验证 Hook 与 hydration', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cascade-nav-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'cascade-nav');
      copyAsset(assetDir);
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'cascade-nav-react-consumer', private: true, type: 'module',
        peerDependencies: { react: '>=19', 'react-dom': '>=19' },
      }, null, 2) + '\n');
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      fs.writeFileSync(path.join(temp, 'app.ts'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createReactCascadeNavBinding } from './assets/cascade-nav/src/bindings/react.ts';",
        "const useCascadeNav = createReactCascadeNavBinding(React as never);",
        LEVELS_SNIPPET,
        "function App() {",
        "  const cascade = useCascadeNav(levels, ['a', 'a1']);",
        "  return React.createElement('div', null,",
        "    ...cascade.view.levels.map((lv, levelIndex) => React.createElement('div', { key: lv.id, 'data-level': lv.id },",
        "      ...lv.options.map((opt) => React.createElement('button', {",
        "        key: opt.id, type: 'button', 'data-level-index': String(levelIndex), 'data-option': opt.id,",
        "        'aria-pressed': lv.action === 'open' ? lv.opened === opt.id : lv.selected === opt.id,",
        "        onClick: () => cascade.select(levelIndex, opt.id),",
        "      }, opt.label)))),",
        "    React.createElement('output', { id: 'open' }, cascade.openPath.join('/')),",
        "    React.createElement('output', { id: 'browse' }, cascade.state.browse.join('/')));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactCascadeNavBinding } from './assets/cascade-nav/src/bindings/react.ts';",
        "const useCascadeNav = createReactCascadeNavBinding(React as never);",
        LEVELS_SNIPPET,
        "function App() {",
        "  const cascade = useCascadeNav(levels, ['a', 'a1']);",
        "  return React.createElement('div', null,",
        "    React.createElement('button', { id: 'pick-b1', type: 'button' }, '打开B1'),",
        "    React.createElement('output', { id: 'open' }, cascade.openPath.join('/')));",
        "}",
        "export function render() { return renderToString(React.createElement(App)); }",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactCascadeNavBinding } from './assets/cascade-nav/src/bindings/react.ts';",
        "const useCascadeNav = createReactCascadeNavBinding(React as never);",
        LEVELS_SNIPPET,
        "function App() {",
        "  const cascade = useCascadeNav(levels, ['a', 'a1']);",
        "  return React.createElement('div', null,",
        "    React.createElement('button', { id: 'pick-b1', type: 'button', onClick: () => { cascade.select(0, 'b'); cascade.select(1, 'b1'); } }, '打开B1'),",
        "    React.createElement('output', { id: 'open' }, cascade.openPath.join('/')));",
        "}",
        "hydrateRoot(document.getElementById('root')!, React.createElement(App));",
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
      assert.match(ssrHtml, /a\/a1/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 cascade-nav React 绑定');
        t.skip('本机没有可用 Chromium/Chrome，跳过浏览器验收');
        return;
      }
      try {
        const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, locale: 'zh-CN' });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

        const appFile = path.join(temp, 'app.html');
        fs.writeFileSync(appFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><div id="root"></div><script>${appJs}</script></body></html>`);
        await page.goto(pathToFileURL(appFile).href);
        await page.waitForSelector('#open', { timeout: 5000 });
        assert.equal(await page.textContent('#open'), 'a/a1');
        await page.click('[data-level-index="1"][data-option="a2"]');
        assert.equal(await page.textContent('#open'), 'a/a2');
        assert.equal(await page.textContent('#browse'), 'a/a2');
        await page.click('[data-level-index="0"][data-option="b"]');
        assert.equal(await page.textContent('#open'), 'a/a2');
        assert.equal(await page.textContent('#browse'), 'b/b1');
        await page.click('[data-level-index="1"][data-option="b1"]');
        assert.equal(await page.textContent('#open'), 'b/b1');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('#pick-b1', { timeout: 5000 });
        await page.waitForTimeout(200);
        await page.click('#pick-b1');
        assert.equal(await page.textContent('#open'), 'b/b1');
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