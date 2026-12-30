import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactButtonBinding, toReactButtonNode } from '../src/bindings/react.ts';
import type { ReactButtonApi } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

interface Rendered {
  tag?: unknown;
  props?: Record<string, unknown>;
  kids?: unknown[];
}

describe('button React 官方薄绑定（注入宿主 API）', () => {
  it('翻译结构节点：class/for 映射、事件名映射、key 与 children 透传', () => {
    const React: ReactButtonApi = {
      createElement: (tag, props, ...children) => ({ tag, props, kids: children }),
    };
    const tree = toReactButtonNode(React, {
      tag: 'button',
      props: { class: 'button', 'data-variant': 'solid', onClick: () => {}, tabindex: '-1' },
      children: ['保存'],
    }, 2) as Rendered;
    assert.equal(tree.tag, 'button');
    assert.equal(tree.props?.['className'], 'button');
    assert.equal(tree.props?.['tabIndex'], '-1');
    assert.equal(typeof tree.props?.['onClick'], 'function');
    assert.equal(tree.props?.['key'], 2);
    assert.deepEqual(tree.kids, ['保存']);
    assert.throws(() => createReactButtonBinding({} as ReactButtonApi), /createElement/);
  });

  it('React JSX children 映射为按钮文案，其余 props 原样回到 Button() 校验', () => {
    const calls: Array<{ tag: unknown; props: Record<string, unknown>; kids: unknown[] }> = [];
    const React: ReactButtonApi = {
      createElement: (tag, props, ...children) => {
        calls.push({ tag, props: props ?? {}, kids: children });
        return calls.at(-1);
      },
    };
    const ReactButton = createReactButtonBinding(React);
    const tree = ReactButton({ variant: 'plain', tone: 'danger', children: '删除' }) as Rendered;
    assert.equal(tree.tag, 'button');
    assert.equal(tree.props?.['className'], 'button');
    assert.equal(tree.props?.['data-variant'], 'plain');
    assert.equal(tree.props?.['data-tone'], 'danger');
    assert.ok(JSON.stringify(calls).includes('删除'));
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
      try {
        return await playwright.chromium.launch(options as never);
      } catch {
        // 尝试下一档
      }
    }
  } catch {
    return null;
  }
  return null;
}

describe('React 垂直样板：复制 button 资产到独立静态/SSR 消费者', () => {
  it('纯静态构建无 Node 服务可交互；SSR 输出后 hydration 无水合错误且可交互', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-button-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'button');
      copyAsset(assetDir);
      fs.cpSync(path.join(ROOT, 'platform/frontend/runtime/view-runtime'), path.join(temp, 'assets', 'view-runtime'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'platform/frontend/bindings/view-bindings'), path.join(temp, 'assets', 'view-bindings'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'button-react-consumer',
        private: true,
        type: 'module',
        imports: {
          '#kaiwu/view-bindings': './assets/view-bindings/index.ts',
          '#kaiwu/view-runtime': './assets/view-runtime/index.ts',
        },
        peerDependencies: { react: '>=19', 'react-dom': '>=19' },
      }, null, 2) + '\n');
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      fs.writeFileSync(path.join(temp, 'static-entry.tsx'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createReactButtonBinding } from './assets/button/src/bindings/react.ts';",
        "const Button = createReactButtonBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "function App() {",
        "  const [count, setCount] = React.useState(0);",
        "  return React.createElement('div', null,",
        "    React.createElement(Button, { id: 'save', variant: 'solid', tone: 'brand', onClick: () => setCount((n) => n + 1) }, '保存'),",
        "    React.createElement('output', { id: 'count' }, String(count)));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr-entry.tsx'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactButtonBinding } from './assets/button/src/bindings/react.ts';",
        "const Button = createReactButtonBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "export function render() {",
        "  return renderToString(React.createElement('div', null,",
        "    React.createElement(Button, { id: 'hydrate-save', variant: 'solid', tone: 'brand' }, '保存'),",
        "    React.createElement('output', { id: 'count' }, '0')));",
        "}",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate-entry.tsx'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactButtonBinding } from './assets/button/src/bindings/react.ts';",
        "const Button = createReactButtonBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "function App() {",
        "  const [count, setCount] = React.useState(0);",
        "  return React.createElement('div', null,",
        "    React.createElement(Button, { id: 'hydrate-save', variant: 'solid', tone: 'brand', onClick: () => setCount((n) => n + 1) }, '保存'),",
        "    React.createElement('output', { id: 'count' }, String(count)));",
        "}",
        "hydrateRoot(document.getElementById('root')!, React.createElement(App));",
      ].join('\n') + '\n');

      const buildOptions = {
        absWorkingDir: temp,
        bundle: true,
        platform: 'browser',
        format: 'iife',
        target: 'chrome120',
        write: false,
        logLevel: 'silent',
        define: { 'process.env.NODE_ENV': '"production"' },
      } as const;
      const staticBuilt = await esbuild.build({ ...buildOptions, entryPoints: ['static-entry.tsx'] });
      const hydrateBuilt = await esbuild.build({ ...buildOptions, entryPoints: ['hydrate-entry.tsx'] });
      const staticJs = staticBuilt.outputFiles[0]?.text ?? '';
      const hydrateJs = hydrateBuilt.outputFiles[0]?.text ?? '';
      assert.ok(staticJs.length > 500 && hydrateJs.length > 500, '消费者 bundle 不应为空');
      for (const js of [staticJs, hydrateJs]) {
        assert.equal(js.includes('platform/frontend/components/button'), false, 'bundle 不得读取平台仓库源码路径');
      }

      const ssrEntry = path.join(temp, 'ssr-entry.tsx');
      const ssrBuilt = await esbuild.build({
        absWorkingDir: temp,
        entryPoints: [ssrEntry],
        bundle: true,
        packages: 'external',
        platform: 'node',
        format: 'esm',
        target: 'node26',
        write: false,
        logLevel: 'silent',
        define: { 'process.env.NODE_ENV': '"production"' },
      });
      const ssrJs = ssrBuilt.outputFiles[0]?.text ?? '';
      const ssrFile = path.join(temp, 'ssr-bundle.mjs');
      fs.writeFileSync(ssrFile, ssrJs);
      const ssrModule = await import(pathToFileURL(ssrFile).href + `?t=${Date.now()}`);
      const ssrHtml = ssrModule.render() as string;
      assert.match(ssrHtml, /id="hydrate-save"/);
      assert.match(ssrHtml, /class="button"/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 React 垂直样板');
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
        const staticHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script>${staticJs}</script></body></html>`;
        const staticFile = path.join(temp, 'dist-static.html');
        fs.writeFileSync(staticFile, staticHtml);
        await page.goto(pathToFileURL(staticFile).href);
        await page.waitForSelector('#save', { timeout: 5000 });
        await page.click('#save');
        assert.equal(await page.textContent('#count'), '1');
        assert.equal(await page.getAttribute('#save', 'data-state'), 'default');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`;
        const hydrateFile = path.join(temp, 'dist-hydrate.html');
        fs.writeFileSync(hydrateFile, hydrateHtml);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('#hydrate-save', { timeout: 5000 });
        await page.click('#hydrate-save');
        assert.equal(await page.textContent('#count'), '1');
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