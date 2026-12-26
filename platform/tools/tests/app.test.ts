import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadAppContext } from '../../app/context.ts';
import { appRegistry, bottomStatus, defaultRouteId, railNavItems, renderOverlay, renderRoute } from '../../app/registry.ts';
import { createAppServer } from '../../app/server.ts';
import { approveStudioEntries, createStudioProject, planStudioContext } from '../../studio/core.ts';
import { initializeWorkspace } from '../../../tooling/workspace/manager/workspace.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');

async function withTemp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-app-')));
  try {
    await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('统一应用注册表：模块无诊断，rail 顺序由注册表决定，路由均有渲染器', async () => {
  await withTemp(async (dir) => {
    const registry = appRegistry();
    assert.equal(registry.diagnostics.length, 0);
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-workspace'), cwd: dir });
    assert.equal(ctx.workspace, null);
    const rail = railNavItems(ctx);
    assert.deepEqual(rail.map((item) => item.id), ['nav.workbench', 'nav.studio', 'nav.workspace', 'nav.projects', 'nav.assets']);
    assert.deepEqual(rail.map((item) => item.routeId), ['workbench.home', 'studio.start', 'workspace.overview', 'projects.list', 'assets.catalog']);
    assert.equal(defaultRouteId(), 'workbench.home');
    for (const routeId of registry.routes.keys()) {
      const page = renderRoute(ctx, routeId);
      assert.ok(page.title.length > 0, `${routeId} 缺少标题`);
      assert.ok(page.html.length > 0, `${routeId} 缺少内容`);
    }
    const notFound = renderRoute(ctx, 'no.such.route');
    assert.match(notFound.html, /无法访问|没有找到/);
  });
});

test('统一应用上下文：真实工作区、Studio 项目与资产目录进入同一上下文，Bottom 如实报告 Runtime 离线', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'App WS', cwd: dir });
    const planned = planStudioContext('我想做一个个人博客官网，展示文章并支持搜索', { name: 'app-blog' });
    const approved = approveStudioEntries(planned, ['suggestion-template', 'requirement-raw'], 'Local User');
    await createStudioProject({ workspaceRoot: workspace.rootPath, context: approved, name: 'app-blog' });

    const ctx = await loadAppContext({ workspace: workspace.rootPath, now: '2026-12-27T07:00:00Z' });
    assert.equal(ctx.mode, 'local');
    assert.equal(ctx.workspace?.name, 'App WS');
    const project = ctx.workspace?.members.find((m) => m.memberId === 'app-blog');
    assert.ok(project);
    assert.equal(project.hasContext, true);
    assert.equal(ctx.studioDrafts.length, 1);
    assert.ok((ctx.studioDrafts[0]?.approvedDecisions ?? 0) >= 1);
    assert.ok(ctx.catalog.length > 0);
    assert.ok(ctx.profiles.length > 0);

    const status = bottomStatus(ctx);
    const runtime = status.items.find((item) => item.id === 'runtime');
    assert.equal(runtime?.level, 'warning');
    assert.equal(runtime?.stale, true);
    assert.equal(status.overall, 'warning');
    for (const item of status.items) {
      assert.ok(item.iconId.length > 0 && item.label.length > 0 && item.detail.length > 0, `${item.id} 不能只靠颜色表达`);
    }
  });
});

test('统一应用 HTTP：唯一五区 Shell、真实资产 CSS、页面与 Overlay 数据全部来自本地事实', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'HTTP App WS', cwd: dir });
    const planned = planStudioContext('我想做一个个人博客官网，展示文章并支持搜索', { name: 'http-blog' });
    const approved = approveStudioEntries(planned, ['suggestion-template', 'requirement-raw'], 'Local User');
    await createStudioProject({ workspaceRoot: workspace.rootPath, context: approved, name: 'http-blog' });

    const handle = createAppServer({ workspace: workspace.rootPath, port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      const home = await fetch(base + '/');
      assert.equal(home.status, 200);
      const html = await home.text();
      for (const marker of ['class="shell hs-shell"', 'class="topbar"', 'class="tabstrip"', 'class="rail"', 'class="content"', 'class="bottom"', 'class="right-overlay"', 'href="/assets/tokens.css"', 'href="/assets/look.css"']) {
        assert.ok(html.includes(marker), '缺少 Shell 结构：' + marker);
      }
      assert.equal(html.split('hs-shell').length - 1, 1, '只允许一个全局 Shell');
      assert.ok(html.includes('HTTP App WS'), '顶栏应展示真实工作区名称');

      const look = await fetch(base + '/assets/look.css');
      assert.equal(look.status, 200);
      const css = await look.text();
      assert.ok(css.includes('.shell{display:grid'));
      assert.ok(css.includes('--sh-row-h:30px'));
      const tokens = await fetch(base + '/assets/tokens.css');
      assert.equal(tokens.status, 200);
      assert.ok((await tokens.text()).includes('--color-bg-surface'));

      const health = await (await fetch(base + '/api/health')).json() as { ok: boolean; product: string; workspaceRoot: string; modules: string[] };
      assert.equal(health.ok, true);
      assert.equal(health.product, 'kaiwu-app');
      assert.equal(health.workspaceRoot, workspace.rootPath);
      assert.deepEqual(health.modules, ['workbench', 'studio', 'workspace', 'projects', 'assets']);

      const context = await (await fetch(base + '/api/context')).json() as { mode: string; workspace: { name: string; projects: number }; nav: { rail: unknown[] }; status: { overall: string } };
      assert.equal(context.mode, 'local');
      assert.equal(context.workspace.name, 'HTTP App WS');
      assert.equal(context.workspace.projects, 1);
      assert.equal(context.nav.rail.length, 5);
      assert.equal(context.status.overall, 'warning');

      const projects = await (await fetch(base + '/api/page?route=projects.list')).json() as { title: string; html: string };
      assert.equal(projects.title, '我的项目');
      assert.ok(projects.html.includes('http-blog'));
      assert.ok(projects.html.includes('data-overlay-kind="inspector"'));
      assert.ok(projects.html.includes('data-resource-id="project:http-blog"'));

      const overlay = await (await fetch(base + '/api/overlay?kind=inspector&resourceId=project:http-blog')).json() as { title: string; html: string };
      assert.equal(overlay.title, '项目详情');
      assert.ok(overlay.html.includes('http-blog'));
      assert.ok(overlay.html.includes('project-context.json'));

      const missing = await fetch(base + '/api/page?route=no.such.route');
      assert.equal(missing.status, 404);

      const workbench = await (await fetch(base + '/api/page?route=workbench.home')).json() as { html: string };
      assert.ok(workbench.html.includes('http-blog'));
      const assets = await (await fetch(base + '/api/page?route=assets.catalog')).json() as { html: string };
      assert.ok(assets.html.includes('console'));
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});

test('CLI：node kaiwu.ts app --help 输出统一应用用法', () => {
  const result = spawnSync(process.execPath, [path.join(REPO_ROOT, 'kaiwu.ts'), 'app', '--help'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Kaiwu 统一应用/);
  assert.match(result.stdout, /--workspace/);
  assert.equal(renderOverlay({ mode: 'local' } as Parameters<typeof railNavItems>[0], 'inspector', 'project:missing').html.includes('没有找到'), true);
});
