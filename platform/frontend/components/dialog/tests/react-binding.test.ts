import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReactDialogBinding, toReactDialogNode } from '../src/bindings/react.ts';
import type { ReactDialogApi } from '../src/bindings/react.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

interface Rendered { tag?: unknown; props?: Record<string, unknown>; kids?: unknown[] }

describe('dialog React 官方薄绑定（注入宿主 API）', () => {
  it('翻译结构节点并保留 React 子节点，事件与 class 映射正确', () => {
    const ReactElement = { $$typeof: Symbol.for('react.transitional.element'), type: 'p', props: { children: '正文' } };
    const React: ReactDialogApi = { createElement: (tag, props, ...children) => ({ tag, props, kids: children }) };
    const tree = toReactDialogNode(React, {
      tag: 'div',
      props: { class: 'dialog', role: 'dialog', onClick: () => {} },
      children: [ReactElement],
    }) as Rendered;
    assert.equal(tree.tag, 'div');
    assert.equal(tree.props?.['className'], 'dialog');
    assert.equal(tree.props?.['role'], 'dialog');
    assert.equal(typeof tree.props?.['onClick'], 'function');
    assert.equal(tree.kids?.[0], ReactElement);
    assert.throws(() => createReactDialogBinding({} as ReactDialogApi), /createElement/);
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

describe('React 宿主交互：dialog 打开/关闭、Escape、遮罩、焦点归还与 hydration', () => {
  it('复制资产到独立 React 消费者，在真实浏览器验证生命周期与 SSR hydration', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dialog-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'dialog');
      copyAsset(assetDir);
      fs.cpSync(path.join(ROOT, 'platform/frontend/runtime/view-runtime'), path.join(temp, 'assets', 'view-runtime'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'platform/frontend/bindings/view-bindings'), path.join(temp, 'assets', 'view-bindings'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'dialog-react-consumer', private: true, type: 'module',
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
        "import { createReactDialogBinding } from './assets/dialog/src/bindings/react.ts';",
        "const Dialog = createReactDialogBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "function App() {",
        "  const [open, setOpen] = React.useState(false);",
        "  const [log, setLog] = React.useState('');",
        "  return React.createElement('div', null,",
        "    React.createElement('button', { id: 'open', onClick: () => setOpen(true) }, '打开'),",
        "    React.createElement('output', { id: 'log' }, log),",
        "    React.createElement(Dialog, {",
        "      id: 'confirm', title: '确认操作', open,",
        "      onClose: (info) => setLog('closed:' + (info && info.reason ? info.reason : '')),",
        "      onOpenChange: (next) => { if (!next) setOpen(false); },",
        "      footer: React.createElement('button', { id: 'cancel', onClick: () => setOpen(false) }, '取消'),",
        "    }, '确定要继续吗？'));",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createReactDialogBinding } from './assets/dialog/src/bindings/react.ts';",
        "const Dialog = createReactDialogBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "export function render() {",
        "  return renderToString(React.createElement(Dialog, { id: 'ssr-dialog', title: '服务端对话框', open: true }, '正文'));",
        "}",
      ].join('\n') + '\n');

      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createReactDialogBinding } from './assets/dialog/src/bindings/react.ts';",
        "const Dialog = createReactDialogBinding(React as never) as unknown as React.ComponentType<Record<string, unknown>>;",
        "function App() {",
        "  const [open, setOpen] = React.useState(true);",
        "  return React.createElement(Dialog, { id: 'ssr-dialog', title: '服务端对话框', open, onOpenChange: (next) => { if (!next) setOpen(false); } }, '正文');",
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
      assert.match(ssrHtml, /role="dialog"/);
      assert.match(ssrHtml, /data-state="open"/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 dialog React 绑定');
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
        await page.waitForTimeout(150);
        if (errors.length > 0) throw new Error('页面错误：' + errors.join(' | '));
        await page.waitForSelector('#open', { timeout: 5000 });
        await page.click('#open');
        await page.waitForSelector('#confirm[data-state="open"]', { timeout: 5000 });
        assert.equal(await page.getAttribute('#confirm', 'role'), 'dialog');
        assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.className), 'dialog__close');

        await page.keyboard.press('Escape');
        await page.waitForSelector('#confirm[data-state="closed"]', { state: 'attached', timeout: 5000 });
        assert.equal(await page.textContent('#log'), 'closed:escape');

        await page.click('#open');
        await page.waitForSelector('#confirm[data-state="open"]', { timeout: 5000 });
        await page.locator('#confirm .dialog__overlay').click({ position: { x: 5, y: 5 }, force: true });
        await page.waitForSelector('#confirm[data-state="closed"]', { state: 'attached', timeout: 5000 });
        assert.equal(await page.textContent('#log'), 'closed:overlay');

        await page.click('#open');
        await page.waitForSelector('#confirm[data-state="open"]', { timeout: 5000 });
        await page.click('#confirm .dialog__close');
        await page.waitForSelector('#confirm[data-state="closed"]', { state: 'attached', timeout: 5000 });
        assert.equal(await page.textContent('#log'), 'closed:');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('#ssr-dialog[data-state="open"]', { timeout: 5000 });
        await page.keyboard.press('Escape');
        await page.waitForSelector('#ssr-dialog[data-state="closed"]', { state: 'attached', timeout: 5000 });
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