import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactInputBinding, toReactInputNode } from '../src/bindings/react.ts';
import type { ReactInputApi } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

describe('input React 官方薄绑定（注入宿主 API）', () => {
  it('翻译结构节点，映射 class/for/readonly 与 React 事件名', () => {
    const React: ReactInputApi = { createElement: (tag, props, ...children) => ({ tag, props, children }) };
    const tree = toReactInputNode(React, {
      tag: 'div', props: { class: 'input', 'data-state': 'default' },
      children: [
        { tag: 'label', props: { for: 'f', class: 'input__label' }, children: ['名称'] },
        { tag: 'input', props: { readonly: true, onChange: () => {}, onKeydown: () => {} } },
      ],
    }) as { tag: string; props: Record<string, unknown>; children: Array<{ tag: string; props: Record<string, unknown> }> };
    assert.equal(tree.props['className'], 'input');
    assert.equal(tree.children[0]?.props['htmlFor'], 'f');
    assert.equal(tree.children[1]?.props['readOnly'], true);
    assert.equal(typeof tree.children[1]?.props['onChange'], 'function');
    assert.equal(typeof tree.children[1]?.props['onKeyDown'], 'function');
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

describe('React 宿主交互：受控/非受控输入、校验、Enter 提交与 SSR hydration', () => {
  it('复制资产到独立 React 消费者，在真实浏览器验证交互与 hydration', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-input-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'input');
      copyAsset(assetDir);
      fs.cpSync(path.join(ROOT, 'platform/frontend/runtime/view-runtime'), path.join(temp, 'assets', 'view-runtime'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'platform/frontend/bindings/view-bindings'), path.join(temp, 'assets', 'view-bindings'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'input-react-consumer', private: true, type: 'module',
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
        "import { createReactInputBinding } from './assets/input/src/bindings/react.ts';",
        "const Input = createReactInputBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "function App() {",
        "  const [value, setValue] = React.useState('');",
        "  const [log, setLog] = React.useState('');",
        "  return React.createElement('div', null,",
        "    React.createElement(Input, { id: 'name', label: '名称', value, required: true,",
        "      onChange: (info) => { setValue(info.value); setLog('change:' + info.value + ':' + (info.source || '')); },",
        "      onBlur: (info) => setLog('blur:' + info.value + ':' + (info.error || 'ok')),",
        "      onCommit: (info) => setLog('commit:' + info.value),",
        "      onClear: () => setLog('clear') }),",
        "    React.createElement('output', { id: 'value' }, value),",
        "    React.createElement('output', { id: 'log' }, log));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactInputBinding } from './assets/input/src/bindings/react.ts';",
        "const Input = createReactInputBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "export function render() { return renderToString(React.createElement(Input, { label: '邮箱', value: 'a@b.co', multiline: false })); }",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactInputBinding } from './assets/input/src/bindings/react.ts';",
        "const Input = createReactInputBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "hydrateRoot(document.getElementById('root')!, React.createElement(Input, { label: '邮箱', value: 'a@b.co' }));",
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
      assert.match(ssrHtml, /<input[^>]+value="a@b\.co"/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 input React 绑定');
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
        await page.waitForSelector('#name', { timeout: 5000 });
        await page.fill('#name', '开物');
        assert.equal(await page.textContent('#value'), '开物');
        assert.equal(await page.textContent('#log'), 'change:开物:input');
        await page.keyboard.press('Enter');
        assert.equal(await page.textContent('#log'), 'commit:开物');
        await page.locator('#name').blur();
        assert.equal(await page.textContent('#log'), 'blur:开物:ok');
        await page.fill('#name', '');
        await page.locator('#name').blur();
        await page.waitForSelector('.input__error', { timeout: 5000 });
        assert.match(await page.textContent('.input__error') ?? '', /必填项/);
        assert.equal(await page.getAttribute('.input', 'data-state'), 'invalid');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('input', { timeout: 5000 });
        assert.equal(await page.inputValue('input'), 'a@b.co');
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