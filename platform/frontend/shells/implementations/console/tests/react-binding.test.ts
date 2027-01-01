import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createConsoleShellBinding } from '../src/bindings/react.ts';
import type { ConsoleShellModel } from '../src/assembly.ts';
import { planContentTracks } from '../src/assembly.ts';
import { layoutTracks } from '../../../../../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from '../../../../../app/page-layouts.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

function reactIcon(iconId: string, options: { size?: string; className?: string } = {}): unknown {
  const className = options.className ? `kw-icon ${options.className}` : 'kw-icon';
  return React.createElement('svg', {
    className, 'data-size': options.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
  }, React.createElement('use', { href: `#icon-${iconId}` }));
}

function representativeModel(): ConsoleShellModel {
  return {
    appTitle: '开物', documentTitle: 'Kaiwu', workspaceName: '本地工作区', projectCount: 2, railTitle: '开物',
    railSwitcher: {
      label: '开物', iconId: 'layout-grid', items: [
        { id: 'local', label: '本地工作区', checked: true },
        { id: 'other', label: '另一个工作区', href: '#/workspace.overview' },
      ],
    },
    accountName: '本地用户', accountSubtitle: 'Local · 仅本机', accountInitial: '本',
    accountMenuItems: [{ id: 'workspace', label: '工作空间', href: '#/workspace.overview' }, { id: 'signout', label: '退出', danger: true }],
    navSections: [
      {
        id: 'main', label: '工作', items: [
          { id: 'home', routeId: 'workbench.home', label: '工作台', iconId: 'house', active: true },
          {
            id: 'projects', routeId: 'projects.list', label: '项目', iconId: 'folder', subtitle: '2 个项目', badge: '2',
            children: [
              { id: 'project-a', routeId: 'projects.detail', label: '项目 A', iconId: 'box' },
              { id: 'project-b', routeId: 'projects.detail', label: '项目 B', iconId: 'box', state: 'planned' },
            ],
          },
        ],
      },
      {
        id: 'system', system: true, items: [
          { id: 'settings', routeId: 'settings.index', label: '设置', iconId: 'settings', state: 'disabled' },
        ],
      },
    ],
    navContext: {
      title: '资产中心', iconId: 'layout-grid', backHref: '#/workbench.home', backLabel: '返回工作台',
      breadcrumb: [{ label: '工作台', href: '#/workbench.home' }, { label: '资产中心', current: true }],
    },
    footerNavItems: [{ id: 'help', routeId: 'help.index', label: '帮助', iconId: 'circle-help' }],
    topActions: [
      { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
      { id: 'docs', label: '文档', iconId: 'book', href: '#/help.index' },
    ],
    saveLabel: '已保存',
    toolbar: [{ id: 'zoom', label: '放大', iconId: 'zoom-in', pressed: true }, { id: 'refresh', label: '刷新', iconId: 'refresh-cw' }],
    viewToggle: [{ id: 'grid', label: '网格', active: true }, { id: 'list', label: '列表' }],
    pageTitle: '工作台', pageHtml: '<p>页面内容</p>',
    tabs: [
      { id: 'local::workbench.home', viewId: 'workbench.home', title: '工作台', iconId: 'house', active: true, pinned: true },
      { id: 'local::projects.list', viewId: 'projects.list', title: '我的项目', iconId: 'folder', active: false },
    ],
    statuses: [
      { level: 'normal', iconId: 'plug-connected', label: '本地', detail: '仅本机' },
      { level: 'attention', stale: true, iconId: 'sync-stale', label: '同步', detail: '待同步' },
    ],
    stylesheets: ['/assets/a.css'], spriteHtml: '', theme: 'cockpit', boot: { route: 'workbench.home' }, clientScript: '',
    overlayTitle: '项目详情', overlayHtml: '<p>浮层内容</p>',
  };
}

describe('console React 官方薄绑定（注入 React API）', () => {
  it('缺少 createElement 时明确拒绝', () => {
    assert.throws(() => createConsoleShellBinding({} as never), /createElement/);
  });

  it('React SSR 输出包含完整壳结构契约', () => {
    const model = representativeModel();
    const binding = createConsoleShellBinding(React);
    // 绑定是组件：必须由 React 调用，外壳交互状态（折叠 / 抽屉 / 菜单 / 溢出）由组件自己持有。
    const reactHtml = renderToStaticMarkup(React.createElement(binding.ConsoleShell as never, {
      ...model,
      page: React.createElement('p', null, '页面内容'),
      overlay: React.createElement('p', null, '浮层内容'),
      icon: reactIcon,
    }));
    for (const marker of ['id="shell"', 'id="nav-main"', 'id="tabs"', 'id="page"', 'id="overlay"', 'data-region="content"', 'data-region="tabstrip"', 'id="page"><p>页面内容</p>', 'id="overlay-body"><p>浮层内容</p>']) {
      assert.ok(reactHtml.includes(marker), `React 输出缺少 ${marker}`);
    }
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

describe('console React 绑定独立消费者：浏览器 DOM 契约与 hydration', () => {
  it('复制资产到独立 React 消费者，浏览器可构建、交互正常且 hydration 无错', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-console-react-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'console');
      copyAsset(assetDir);
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
        name: 'console-react-consumer', private: true, type: 'module',
        peerDependencies: { react: '>=19', 'react-dom': '>=19' },
      }, null, 2) + '\n');
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      const modelSnippet = [
        "const base = {",
        "  appTitle: '开物', documentTitle: 'Kaiwu', workspaceName: '本地工作区', projectCount: 2, railTitle: '开物',",
        "  railSwitcher: { label: '开物', iconId: 'layout-grid', items: [{ id: 'local', label: '本地工作区', checked: true }, { id: 'other', label: '另一个工作区', href: '#/workspace.overview' }] },",
        "  accountName: '本地用户', accountSubtitle: 'Local · 仅本机', accountInitial: '本',",
        "  accountMenuItems: [{ id: 'workspace', label: '工作空间', href: '#/workspace.overview' }, { id: 'signout', label: '退出', danger: true }],",
        "  navSections: [",
        "    { id: 'main', label: '工作', items: [",
        "      { id: 'home', routeId: 'workbench.home', label: '工作台', iconId: 'house', active: true },",
        "      { id: 'projects', routeId: 'projects.list', label: '项目', iconId: 'folder', subtitle: '2 个项目', badge: '2', children: [",
        "        { id: 'project-a', routeId: 'projects.detail', label: '项目 A', iconId: 'box' },",
        "        { id: 'project-b', routeId: 'projects.detail', label: '项目 B', iconId: 'box', state: 'planned' },",
        "      ] },",
        "    ] },",
        "    { id: 'system', system: true, items: [{ id: 'settings', routeId: 'settings.index', label: '设置', iconId: 'settings', state: 'disabled' }] },",
        "  ],",
        "  navContext: { title: '资产中心', iconId: 'layout-grid', backHref: '#/workbench.home', backLabel: '返回工作台', breadcrumb: [{ label: '工作台', href: '#/workbench.home' }, { label: '资产中心', current: true }] },",
        "  footerNavItems: [{ id: 'help', routeId: 'help.index', label: '帮助', iconId: 'circle-help' }],",
        "  topActions: [{ id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false }, { id: 'docs', label: '文档', iconId: 'book', href: '#/help.index' }],",
        "  saveLabel: '已保存',",
        "  toolbar: [{ id: 'zoom', label: '放大', iconId: 'zoom-in', pressed: true }, { id: 'refresh', label: '刷新', iconId: 'refresh-cw' }],",
        "  viewToggle: [{ id: 'grid', label: '网格', active: true }, { id: 'list', label: '列表' }],",
        "  pageTitle: '工作台', overlayTitle: '项目详情', tabs: [",
        "    { id: 'local::workbench.home', viewId: 'workbench.home', title: '工作台', iconId: 'house', active: true, pinned: true },",
        "    { id: 'local::projects.list', viewId: 'projects.list', title: '我的项目', iconId: 'folder', active: false },",
        "  ],",
        "  statuses: [{ level: 'normal', iconId: 'plug-connected', label: '本地', detail: '仅本机' }, { level: 'attention', stale: true, iconId: 'sync-stale', label: '同步', detail: '待同步' }],",
        "};",
        "const icon = (iconId, options = {}) => React.createElement('svg', { className: options.className ? `kw-icon ${options.className}` : 'kw-icon', 'data-size': options.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' }, React.createElement('use', { href: `#icon-${iconId}` }));",
      ].join('\n') + '\n';

      fs.writeFileSync(path.join(temp, 'app.ts'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createConsoleShellBinding } from './assets/console/src/bindings/react.ts';",
        "const { ConsoleShell } = createConsoleShellBinding(React as never);",
        modelSnippet,
        "function App() {",
        "  return React.createElement(ConsoleShell, { ...base, page: React.createElement('p', null, '页面内容'), overlay: React.createElement('p', null, '浮层内容'), icon } as never);",
        "}",
        "createRoot(document.getElementById('root')!).render(React.createElement(App));",
      ].join('\n') + '\n');
      fs.writeFileSync(path.join(temp, 'ssr.ts'), [
        "import * as React from 'react';",
        "import { renderToString } from 'react-dom/server';",
        "import { createConsoleShellBinding } from './assets/console/src/bindings/react.ts';",
        "const { ConsoleShell } = createConsoleShellBinding(React as never);",
        modelSnippet,
        "function App() {",
        "  return React.createElement(ConsoleShell, { ...base, page: React.createElement('p', null, '页面内容'), overlay: React.createElement('p', null, '浮层内容'), icon } as never);",
        "}",
        "export function render() { return renderToString(React.createElement(App)); }",
      ].join('\n') + '\n');
      fs.writeFileSync(path.join(temp, 'hydrate.ts'), [
        "import * as React from 'react';",
        "import { hydrateRoot } from 'react-dom/client';",
        "import { createConsoleShellBinding } from './assets/console/src/bindings/react.ts';",
        "const { ConsoleShell } = createConsoleShellBinding(React as never);",
        modelSnippet,
        "function App() {",
        "  return React.createElement(ConsoleShell, { ...base, page: React.createElement('p', null, '页面内容'), overlay: React.createElement('p', null, '浮层内容'), icon } as never);",
        "}",
        "hydrateRoot(document.getElementById('root')!, React.createElement(App));",
      ].join('\n') + '\n');

      const buildOptions = {
        absWorkingDir: temp, bundle: true, platform: 'browser', format: 'iife', target: 'chrome120',
        write: false, logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' },
      } as const;
      const appJs = (await esbuild.build({ ...buildOptions, entryPoints: ['app.ts'] })).outputFiles[0]?.text ?? '';
      const hydrateJs = (await esbuild.build({ ...buildOptions, entryPoints: ['hydrate.ts'] })).outputFiles[0]?.text ?? '';
      const ssrBuilt = await esbuild.build({
        absWorkingDir: temp, entryPoints: ['ssr.ts'], bundle: true, packages: 'external',
        platform: 'node', format: 'esm', target: 'node26', write: false, logLevel: 'silent',
        define: { 'process.env.NODE_ENV': '"production"' },
      });
      const ssrFile = path.join(temp, 'ssr-bundle.mjs');
      fs.writeFileSync(ssrFile, ssrBuilt.outputFiles[0]?.text ?? '');
      const ssrModule = await import(pathToFileURL(ssrFile).href + `?t=${Date.now()}`);
      const ssrHtml = ssrModule.render() as string;
      assert.match(ssrHtml, /id="shell"/);
      assert.match(ssrHtml, /id="page"><p>页面内容<\/p>/);

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证 console React 绑定');
        t.skip('本机没有可用 Chromium/Chrome，跳过浏览器验收');
        return;
      }
      try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

        const buildFile = path.join(temp, 'build.html');
        fs.writeFileSync(buildFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><div id="root"></div><script>${appJs}</script></body></html>`);
        await page.goto(pathToFileURL(buildFile).href);
        await page.waitForSelector('#shell', { timeout: 5000 });
        assert.equal(await page.locator('#nav-main [data-nav="home"]').getAttribute('aria-current'), 'page');
        assert.equal(await page.locator('.kw-tab.is-active .kw-tab-name').textContent(), '工作台');
        assert.equal(await page.locator('#tab-close-all').getAttribute('hidden'), null);
        assert.equal(await page.locator('#rail-space').evaluate((el) => (el as HTMLElement).style.width), 'var(--kw-c-rail-width)');
        assert.deepEqual(errors, [], errors.join(' | '));

        errors.length = 0;
        const hydrateFile = path.join(temp, 'hydrate.html');
        fs.writeFileSync(hydrateFile, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><div id="root">${ssrHtml}</div><script>${hydrateJs}</script></body></html>`);
        await page.goto(pathToFileURL(hydrateFile).href);
        await page.waitForSelector('#shell', { timeout: 5000 });
        await page.waitForTimeout(200);
        assert.equal(await page.locator('#nav-main [data-nav="home"]').getAttribute('aria-current'), 'page');
        assert.deepEqual(errors, [], errors.join(' | '));
        await context.close();
      } finally {
        await browser.close().catch(() => {});
      }
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  it('内容区按分区轨道切格：主从出两格、单栏保持既有结构、断点下退回单栏', () => {
    assert.equal(planContentTracks('single', layoutTracks(pageLayoutById('single'))), undefined, '单区不该启用网格');

    const base = layoutTracks(pageLayoutById('split-detail'));
    const plan = planContentTracks('split-detail', {
      ...base,
      regions: base.regions.map((region) => (region.id === 'detail' ? { ...region, content: React.createElement('p', null, '从区') } : region)),
    } as never);
    assert.deepEqual(plan?.cells.map((cell) => `${cell.region}:${cell.content}`), ['primary:page', 'detail:detail']);
    assert.ok(plan?.cells.find((cell) => cell.region === 'detail')?.node !== undefined, '本格内容没进格子');
    assert.equal(plan?.columns, 'minmax(0, 2fr) minmax(0, 1fr)');

    // tablet 下从区退出排布：没有第二个可见区，就该退回单栏既有结构，而不是留个空格子。
    assert.equal(planContentTracks('split-detail', layoutTracks(pageLayoutById('split-detail'), 'tablet')), undefined);

    const binding = createConsoleShellBinding(React);
    const html = renderToStaticMarkup(React.createElement(binding.ConsoleShell as never, {
      ...representativeModel(),
      contentTracks: plan,
      page: React.createElement('p', null, '页面内容'),
      overlay: React.createElement('p', null, '浮层内容'),
      icon: reactIcon,
    }));
    assert.ok(html.includes('data-kw-layout="split-detail"'), '缺少布局标记，外壳没消费轨道');
    assert.ok(html.includes('data-layout-region="primary"'), '缺主区');
    assert.ok(html.includes('data-layout-region="detail"'), '缺从区');
    assert.ok(html.includes('<p>从区</p>'), '从区内容没进格子');
    assert.equal((html.match(/id="page"/g) ?? []).length, 1, '页面主体只能落一格');
  });
});
