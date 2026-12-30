import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactCheckboxBinding, toReactCheckboxNode } from '../src/bindings/react.ts';
import type { ReactCheckboxApi } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

describe('checkbox React 官方薄绑定（注入宿主 API）', () => {
  it('翻译结构节点，映射 class/for 与 React 事件名', () => {
    const React: ReactCheckboxApi = { createElement: (tag, props, ...children) => ({ tag, props, children }) };
    const tree = toReactCheckboxNode(React, {
      tag: 'div', props: { class: 'checkbox' },
      children: [{ tag: 'label', props: { for: 'c' }, children: [{ tag: 'input', props: { checked: true, onChange: () => {} } }] }],
    }) as { props: Record<string, unknown>; children: Array<{ props: Record<string, unknown>; children: Array<{ props: Record<string, unknown> }> }> };
    assert.equal(tree.props['className'], 'checkbox');
    assert.equal(tree.children[0]?.props['htmlFor'], 'c');
    assert.equal(tree.children[0]?.children[0]?.props['checked'], true);
    assert.equal(typeof tree.children[0]?.children[0]?.props['onChange'], 'function');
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

describe('React 宿主交互：受控/非受控勾选、事件信息与 SSR hydration', () => {
  it('复制资产到独立 React 消费者，在真实浏览器验证交互与 hydration', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-checkbox-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'checkbox');
      copyAsset(assetDir);
      fs.cpSync(path.join(ROOT, 'platform/frontend/runtime/view-runtime'), path.join(temp, 'assets', 'view-runtime'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'platform/frontend/bindings/view-bindings'), path.join(temp, 'assets', 'view-bindings'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'checkbox-react-consumer', private: true, type: 'module',
        imports: {
          '#kaiwu/view-bindings': './assets/view-bindings/index.ts',
          '#kaiwu/view-runtime': './assets/view-runtime/index.ts',
        },
        peerDependencies: { react: '>=19', 'react-dom': '>=19' },
      }, null, 2) + '\n');
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      fs.writeFileSync(path.join(temp, 'app.ts'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createReactCheckboxBinding } from './assets/checkbox/src/bindings/react.ts';",
        "const Checkbox = createReactCheckboxBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "function App() {",
        "  const [checked, setChecked] = React.useState(false);",
        "  const [log, setLog] = React.useState('');",
        "  return React.createElement('div', null,",
        "    React.createElement(Checkbox, { id: 'agree', label: '同意协议', checked,",
        "      onChange: (info) => { setChecked(info.checked); setLog('controlled:' + info.checked); } }),",
        "    React.createElement('button', { id: 'commit', type: 'button', onClick: () => setChecked(true) }, '外部勾选'),",
        "    React.createElement('output', { id: 'state' }, String(checked)),",
        "    React.createElement(Checkbox, { id: 'free', label: '订阅更新', hint: '可随时取消',",
        "      onChange: (info) => setLog('free:' + info.checked) }),",
        "    React.createElement('output', { id: 'log' }, log));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactCheckboxBinding } from './assets/checkbox/src/bindings/react.ts';",
        "const Checkbox = createReactCheckboxBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "export function render() { return renderToString(React.createElement(Checkbox, { label: '记住我', checked: false })); }",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactCheckboxBinding } from './assets/checkbox/src/bindings/react.ts';",
        "const Checkbox = createReactCheckboxBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "hydrateRoot(document.getElementById('root')!, React.createElement(Checkbox, { label: '记住我', checked: false }));",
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
      assert.match(ssrHtml, /<label[^>]+for="[^"]+"/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 checkbox React 绑定');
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
        await page.waitForSelector('#agree', { timeout: 5000 });
        // 受控组件：父组件通过 onChange 接收新值并回写，勾选状态始终跟 props 同步。
        await page.click('label[for="agree"]');
        assert.equal(await page.isChecked('#agree'), true);
        assert.equal(await page.textContent('#log'), 'controlled:true');
        assert.equal(await page.textContent('#state'), 'true');
        await page.click('label[for="agree"]');
        assert.equal(await page.isChecked('#agree'), false);
        assert.equal(await page.textContent('#log'), 'controlled:false');
        await page.click('#commit');
        assert.equal(await page.isChecked('#agree'), true);
        assert.equal(await page.textContent('#state'), 'true');
        await page.click('label[for="free"]');
        assert.equal(await page.isChecked('#free'), true);
        assert.equal(await page.textContent('#log'), 'free:true');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('input[type="checkbox"]', { timeout: 5000 });
        await page.click('label.checkbox__control');
        assert.equal(await page.isChecked('input[type="checkbox"]'), false);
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