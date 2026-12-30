import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadAppContext } from '../../app/context.ts';
import { appNavigation, appRegistry, bottomStatus, defaultRouteId, renderOverlay, renderRoute } from '../../app/registry.ts';
import { modulePageHtml } from '../../app/react-page.ts';
import { createAppServer } from '../../app/server.ts';
import { approveStudioEntries, createStudioDraft, createStudioProject, draftPath, planStudioContext, writeStudioDraft, type StudioPlan } from '../../studio/core.ts';
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace } from '../../../tooling/workspace/manager/workspace.ts';

installPlatformPorts();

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
    const navView = appNavigation(ctx, { routeId: defaultRouteId() });
    const rail = navView.sections.filter((section) => section.role === 'primary').flatMap((section) => section.items).filter((item) => item.target !== undefined);
    assert.deepEqual(rail.map((item) => item.id), ['nav.workbench', 'nav.studio', 'nav.workspace', 'nav.projects', 'nav.assets']);
    assert.deepEqual(rail.map((item) => item.target?.routeId), ['workbench.home', 'studio.start', 'workspace.overview', 'projects.list', 'assets.catalog']);
    assert.equal(defaultRouteId(), 'workbench.home');
    for (const routeId of registry.routes.keys()) {
      const page = renderRoute(ctx, routeId);
      assert.ok(page.title.length > 0, `${routeId} 缺少标题`);
      assert.ok(modulePageHtml(page).length > 0, `${routeId} 缺少内容`);
    }
    const notFound = modulePageHtml(renderRoute(ctx, 'no.such.route'));
    assert.match(notFound, /无法访问|没有找到/);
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
      for (const marker of ['data-theme="cockpit"', 'class="kw-shell"', 'class="kw-row kw-topbar"', 'class="kw-tabbar kw-row"', 'class="kw-rail kw-panel"', 'class="kw-center kw-panel"', 'class="kw-bottom-wrap kw-panel"', 'class="kw-right"', 'href="/assets/tokens.css"', 'href="/assets/shell.css"', 'data-kaiwu-sprite', 'class="kw-icon"', '<use href="#icon-home">', 'kw-tab-close-all', 'kw-account-bar']) {
        assert.ok(html.includes(marker), '缺少 Shell 结构：' + marker);
      }
      assert.equal(html.split('class="kw-shell"').length - 1, 1, '只允许一个全局 Shell');
      assert.ok(html.includes('HTTP App WS'), '顶栏应展示真实工作区名称');
      assert.equal(/[▦▤▣◫＋☰◐✖×]/.test(html), false, 'Shell 不得再使用字符图标，必须来自 svg-icons 资产');
      assert.match(html, /<svg class="kw-icon"[^>]*><use href="#icon-(package|panel-left|home)"><\/use><\/svg>/, '导航与外壳应使用标准 SVG 图标节点');
      for (const id of ['nav.workbench', 'nav.studio', 'nav.workspace', 'nav.projects']) assert.ok(html.includes('data-nav="' + id + '"'), '主导航应保留一级入口：' + id);
      assert.ok(html.includes('data-group="nav.assets"'), '资产中心子树挂在主导航');
      assert.equal((html.match(/class="kw-tab[ "]/g) ?? []).length, 1, '首屏应渲染当前路由标签');
      assert.match(html, /class="kw-tab[^"]*"[\s\S]*?<use href="#icon-home"><\/use>/, '标签应带路由图标');

      for (const asset of ['tokens', 'base', 'texture', 'shell-geometry', 'theme', 'surface', 'button', 'row', 'tabs', 'icon', 'shell']) {
        const res = await fetch(base + `/assets/${asset}.css`);
        assert.equal(res.status, 200, `驾驶舱资产 /assets/${asset}.css 应可读取`);
        assert.ok((await res.text()).length > 0, `/assets/${asset}.css 不应为空`);
      }
      assert.equal((await fetch(base + '/evidence/artifact/components-table-desktop.png')).status, 404, '资产中心不再提供运行截图，运行证据只属于测试管线');
      const shellCss = await (await fetch(base + '/assets/shell.css')).text();
      assert.ok(shellCss.includes('.kw-shell'), '壳样式应来自 console/appearance/shell.css');
      assert.ok(shellCss.includes('.kw-rail'), '壳样式应包含驾驶舱左栏规则');
      assert.match(shellCss, /\.kw-status\s*\{[^}]*display:\s*flex[^}]*align-items:\s*center/, '底栏状态垂直居中应归 Console 资产');
      const appStyle = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
      assert.doesNotMatch(appStyle, /\.kw-status\b|\.kw-right-panel\b/, '统一应用不得覆盖 Console 资产的底栏与右浮层样式');
      const geometryCss = await (await fetch(base + '/assets/shell-geometry.css')).text();
      assert.ok(geometryCss.includes('--kw-c-rail-width: 232px'), '几何变量应由 cockpit-tokens 提供');
      const tokens = await fetch(base + '/assets/tokens.css');
      assert.equal(tokens.status, 200);
      assert.ok((await tokens.text()).includes('--kw-s-color-surface-panel'));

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
      assert.ok(projects.html.includes('data-template="list"'), '项目列表页应由列表页模板骨架承载');
      assert.ok(projects.html.includes('class="template-list"'));
      for (const region of ['page-header', 'collection', 'footer']) assert.ok(projects.html.includes('data-region="' + region + '"'), '项目列表缺少模板区域：' + region);
      assert.ok(projects.html.includes('http-blog'));
      assert.ok(projects.html.includes('data-overlay-kind="inspector"'));
      assert.ok(projects.html.includes('data-resource-id="project:http-blog"'));

      const overlay = await (await fetch(base + '/api/overlay?kind=inspector&resourceId=project:http-blog')).json() as { title: string; data: { memberId: string; found: boolean; hasContext: boolean } };
      assert.equal(overlay.title, '项目详情');
      assert.equal(overlay.data.memberId, 'http-blog');
      assert.equal(overlay.data.found, true);
      assert.equal(typeof overlay.data.hasContext, 'boolean');
      const overlayNode = renderOverlay(await loadAppContext({ workspace: workspace.rootPath, cwd: dir }), 'inspector', 'project:http-blog');
      assert.equal(modulePageHtml(overlayNode).includes('project-context.json'), true);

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

test('统一应用 Studio：从需求生成带技术规划的草稿，显式批准后按规划创建独立项目', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'Studio Flow WS', cwd: dir });
    const handle = createAppServer({ workspace: workspace.rootPath, port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    const form = (values: Array<[string, string]>): RequestInit => ({
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(values),
    });
    try {
      const emptyCtx = await (await fetch(base + '/api/context')).json() as { counts: { pendingStudioDrafts: number } };
      assert.equal(emptyCtx.counts.pendingStudioDrafts, 0);

      const created = await fetch(base + '/api/studio/drafts', form([
        ['requirement', '我想做一个个人博客官网，展示文章并支持搜索'],
        ['name', 'app-plan-blog'],
        ['template', 'static-site'],
      ]));
      assert.equal(created.status, 200);
      const createdBody = await created.json() as { ok: boolean; route: string };
      assert.equal(createdBody.ok, true);
      assert.equal(createdBody.route, 'studio.start?draft=app-plan-blog');

      const home = await (await fetch(base + '/api/page?route=studio.start')).json() as { html: string };
      assert.ok(home.html.includes('app-plan-blog'), '统一应用应列出真实待确认草稿');
      assert.ok(home.html.includes('规划模块 3'), '草稿应展示规划模块数量');

      const draftPage = await (await fetch(base + '/api/page?route=studio.start&draft=app-plan-blog')).json() as { html: string };
      assert.ok(draftPage.html.includes('技术规划'));
      assert.ok(draftPage.html.includes('src/modules'));
      assert.ok(draftPage.html.includes('显式批准产品决策'));
      assert.ok(draftPage.html.includes('2 显式批准产品决策'));
      assert.equal(draftPage.html.includes('action="/api/studio/drafts/app-plan-blog/create"'), false, '未批准前不应出现创建项目入口');

      const unapproved = await fetch(base + '/api/studio/drafts/app-plan-blog/create', { method: 'POST' });
      assert.equal(unapproved.status, 400);
      assert.match((await unapproved.json() as { error: string }).error, /尚未由用户显式批准/);

      const approved = await fetch(base + '/api/studio/drafts/app-plan-blog/approve', form([
        ['ids', 'suggestion-template'],
        ['ids', 'requirement-raw'],
        ['approvedBy', 'App Owner'],
      ]));
      assert.equal(approved.status, 200);
      assert.equal((await approved.json() as { route: string }).route, 'studio.start?draft=app-plan-blog');

      const approvedPage = await (await fetch(base + '/api/page?route=studio.start&draft=app-plan-blog')).json() as { html: string };
      assert.ok(approvedPage.html.includes('action="/api/studio/drafts/app-plan-blog/create"'), '批准后应出现创建项目入口');

      const made = await fetch(base + '/api/studio/drafts/app-plan-blog/create', { method: 'POST' });
      assert.equal(made.status, 200);
      const madeBody = await made.json() as { ok: boolean; route: string; memberId: string };
      assert.equal(madeBody.ok, true);
      assert.equal(madeBody.route, 'projects.list');
      assert.equal(madeBody.memberId, 'app-plan-blog');

      const root = path.join(workspace.rootPath, 'projects/app-plan-blog');
      assert.equal(fs.existsSync(path.join(root, 'src/modules/catalog/index.ts')), true);
      assert.equal(fs.existsSync(path.join(root, 'src/modules/search/index.ts')), true);
      const manifest = JSON.parse(fs.readFileSync(path.join(root, 'kaiwu.project.json'), 'utf8')) as { modules: Array<{ moduleId: string }>; metadata: Record<string, { plan?: { modules: unknown[] } }> };
      assert.ok(manifest.modules.some((mod) => mod.moduleId === 'catalog'));
      assert.ok(manifest.metadata['kaiwu.studio']?.plan?.modules.length);
      assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /先规划后编码/);

      const projects = await (await fetch(base + '/api/page?route=projects.list')).json() as { html: string };
      assert.ok(projects.html.includes('app-plan-blog'));
      const ctx = await (await fetch(base + '/api/context')).json() as { counts: { pendingStudioDrafts: number }; workspace: { projects: number } };
      assert.equal(ctx.counts.pendingStudioDrafts, 0);
      assert.equal(ctx.workspace.projects, 1);
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});

test('统一应用 Studio 分步推演：按里程碑顺序展示切片、验收与任务/验收状态', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'Studio Steps WS', cwd: dir });
    const plan: StudioPlan = {
      schema: 'kaiwu.studio-plan/1',
      source: 'ai',
      summary: '按文章站需求定制的三步规划。',
      targetUsers: ['内容作者'],
      coreScenarios: ['发布文章', '检索文章'],
      inScope: ['文章发布与检索'],
      outOfScope: ['账号体系'],
      modules: [
        { id: 'catalog', name: '文章目录', responsibility: '维护文章索引。', directory: 'src/modules/catalog', entrypoint: 'src/modules/catalog/index.ts' },
        { id: 'search', name: '检索', responsibility: '提供关键词检索。', directory: 'src/modules/search', entrypoint: 'src/modules/search/index.ts' },
      ],
      directories: [{ path: 'tests', purpose: '行为与回归测试。' }],
      dataAndContracts: ['首期使用项目内本地数据模型。'],
      verification: ['npm test'],
      milestones: [
        { id: 'slice-1', title: '数据骨架', slice: '建立文章模型与本地存取。', acceptance: 'npm test 通过文章模型用例。' },
        { id: 'slice-2', title: '检索切片', slice: '实现关键词检索模块。', acceptance: '检索模块用例全部通过。' },
        { id: 'slice-3', title: '联调验收', slice: '串联发布与检索。', acceptance: '端到端用例通过且无回归。' },
      ],
    };
    const draft = createStudioDraft('做一个带检索的文章站', { name: 'steps-demo', plan });
    const firstTask = draft.context.entries.find((entry) => entry.id === 'task-slice-1');
    assert.ok(firstTask);
    firstTask.status = 'completed';
    writeStudioDraft(draftPath(workspace.rootPath, draft.name), draft);

    const ctx = await loadAppContext({ workspace: workspace.rootPath, cwd: dir });
    const page = modulePageHtml(renderRoute(ctx, 'studio.start', { draft: 'steps-demo' }));
    assert.match(page, /分步推演/);
    assert.match(page, /共 3 步/);
    assert.match(page, /已完成 1 步/);
    assert.match(page, /AI 技术主控定制/);
    assert.match(page, /第 1 步/);
    assert.match(page, /第 3 步/);
    assert.ok(page.indexOf('第 1 步') < page.indexOf('第 3 步'), '里程碑应按规划顺序展示');
    assert.match(page, /建立文章模型与本地存取。/, '应展示交付切片原文');
    assert.match(page, /端到端用例通过且无回归。/, '应展示验收条件原文');
    assert.match(page, /未开工/, '未完成里程碑应标未开工');
    assert.match(page, /待验收/);
  });
});

test('统一应用 Studio：AI 技术主控可提交定制规划，校验后替换基线并同步里程碑任务', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'Plan Submit WS', cwd: dir });
    const handle = createAppServer({ workspace: workspace.rootPath, port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    const form = (values: Array<[string, string]>): RequestInit => ({
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(values),
    });
    const postPlan = (plan: unknown): Promise<Response> => fetch(base + '/api/studio/drafts/plan-submit/plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plan }),
    });
    const aiPlan = {
      schema: 'kaiwu.studio-plan/1',
      source: 'ai',
      summary: '按文章站需求定制的三步方案。',
      targetUsers: ['内容作者'],
      coreScenarios: ['发布文章', '检索文章'],
      inScope: ['文章发布与检索'],
      outOfScope: ['账号体系'],
      modules: [{ id: 'catalog', name: '文章目录', responsibility: '维护文章索引。', directory: 'src/modules/catalog', entrypoint: 'src/modules/catalog/index.ts' }],
      directories: [{ path: 'tests', purpose: '行为与回归测试。' }],
      dataAndContracts: ['首期使用项目内本地数据模型。'],
      verification: ['npm test'],
      milestones: [
        { id: 'slice-1', title: '数据骨架', slice: '建立文章模型与本地存取。', acceptance: 'npm test 通过文章模型用例。' },
        { id: 'slice-2', title: '检索切片', slice: '实现关键词检索模块。', acceptance: '检索模块用例全部通过。' },
        { id: 'slice-3', title: '联调验收', slice: '串联发布与检索。', acceptance: '端到端用例通过且无回归。' },
      ],
    };
    try {
      const created = await fetch(base + '/api/studio/drafts', form([
        ['requirement', '我想做一个个人博客官网，展示文章并支持搜索'],
        ['name', 'plan-submit'],
        ['template', 'static-site'],
      ]));
      assert.equal(created.status, 200);

      const baselinePage = await (await fetch(base + '/api/page?route=studio.start&draft=plan-submit')).json() as { html: string };
      assert.match(baselinePage.html, /基线模板切片/);

      const submitted = await postPlan(aiPlan);
      const submittedBody = await submitted.json() as { ok: boolean; source: string; milestones: number };
      assert.equal(submitted.status, 200, JSON.stringify(submittedBody));
      assert.equal(submittedBody.ok, true);
      assert.equal(submittedBody.source, 'ai');
      assert.equal(submittedBody.milestones, 3);

      const aiPage = await (await fetch(base + '/api/page?route=studio.start&draft=plan-submit')).json() as { html: string };
      assert.match(aiPage.html, /AI 技术主控定制/);
      assert.match(aiPage.html, /共 3 步/);
      assert.match(aiPage.html, /建立文章模型与本地存取。/);

      const notAi = await postPlan({ ...aiPlan, source: 'baseline' });
      assert.equal(notAi.status, 400);
      assert.match((await notAi.json() as { error: string }).error, /必须声明 source: "ai"/);

      const invalid = await postPlan({ ...aiPlan, milestones: [] });
      assert.equal(invalid.status, 400);
      assert.match((await invalid.json() as { error: string }).error, /至少需要一个里程碑/);

      const badBody = await fetch(base + '/api/studio/drafts/plan-submit/plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'not-json' });
      assert.equal(badBody.status, 400);

      const approved = await fetch(base + '/api/studio/drafts/plan-submit/approve', form([
        ['ids', 'suggestion-template'],
        ['ids', 'requirement-raw'],
        ['approvedBy', 'Plan Owner'],
      ]));
      assert.equal(approved.status, 200);
      const made = await fetch(base + '/api/studio/drafts/plan-submit/create', { method: 'POST' });
      assert.equal(made.status, 200);
      const contextFile = JSON.parse(fs.readFileSync(path.join(workspace.rootPath, 'projects/plan-submit/project-context.json'), 'utf8')) as { entries: Array<{ id: string }>; acceptance: Array<{ id: string }> };
      assert.ok(contextFile.entries.some((entry) => entry.id === 'task-slice-3'), '定制规划的里程碑应写入项目上下文');
      assert.ok(contextFile.acceptance.some((item) => item.id === 'acc-slice-3'));
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});

test('统一应用无工作区时，Studio 明确提示引导而不是展示假数据', async () => {
  await withTemp(async (dir) => {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'missing'), cwd: dir });
    const page = modulePageHtml(renderRoute(ctx, 'studio.start'));
    assert.match(page, /尚未打开本地工作区/);
    assert.match(page, /--workspace/);
    assert.equal(page.includes('data-kw-post action="/api/studio/drafts"'), false);
  });
});

test('CLI：node kaiwu.ts app --help 输出统一应用用法', () => {
  const result = spawnSync(process.execPath, [path.join(REPO_ROOT, 'kaiwu.ts'), 'app', '--help'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Kaiwu 统一应用/);
  assert.match(result.stdout, /--workspace/);
  assert.equal(modulePageHtml(renderOverlay({ mode: 'local' } as Parameters<typeof renderRoute>[0], 'inspector', 'project:missing')).includes('没有找到'), true);
});

test('统一应用直达路由：?route 首屏渲染目标页面，客户端入口接管 hash 路由与刷新保持', async () => {
  await withTemp(async (dir) => {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'missing'), cwd: dir });
    const { renderShellDocument } = await import('../../app/render.ts');
    const html = renderShellDocument(ctx, { routeId: 'studio.start' });
    assert.ok(html.includes('创建应用'), '按 routeId 渲染时应输出目标页面');
    assert.match(html, /class="kw-tab is-active"[^>]*data-tab="local::studio\.start"/, '标签应由当前路由初始化');
    assert.match(html, /data-route="studio\.start"[^>]*aria-current="page"/, '导航应高亮当前路由');
    assert.ok(html.includes('window.__KAIWU_APP__'), '文档应序列化客户端入口的壳模型');
    assert.ok(html.includes('src="/client.js"'), '文档应加载统一客户端入口');
    const payload = /__KAIWU_APP__ = (\{.+?\});<\/script>/s.exec(html);
    assert.ok(payload !== null, '壳模型需可被客户端读取');
    const model = JSON.parse((payload as RegExpExecArray)[1] as string) as { route: string; layout: string; model: { tabs: Array<{ viewId: string }> } };
    assert.equal(model.route, 'studio.start', '壳模型的首屏路由来自服务端判定');
    assert.equal(model.layout, 'console');
    assert.equal(model.model.tabs[0]?.viewId, 'studio.start', '首屏页签来自服务端');
  });
});

test('统一应用路径路由：一个路由一个目录，三种形态共用同一地址（ADR-20261230 D4）', async () => {
  await withTemp(async (dir) => {
    const handle = createAppServer({ workspace: path.join(dir, 'missing'), port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      const root = await fetch(base + '/');
      assert.equal(root.status, 200, '根路径落在默认路由');
      assert.ok((await root.text()).includes('data-route="workbench.home"'));

      const page = await fetch(base + '/studio/start/');
      assert.equal(page.status, 200, '目录路径直达目标路由');
      const html = await page.text();
      assert.match(html, /class="kw-tab is-active"[^>]*data-tab="local::studio\.start"/);
      const payload = /__KAIWU_APP__ = (\{.+?\});<\/script>/s.exec(html);
      assert.equal((JSON.parse((payload as RegExpExecArray)[1] as string) as { route: string }).route, 'studio.start');

      const trailing = await fetch(base + '/studio/start?draft=abc', { redirect: 'manual' });
      assert.equal(trailing.status, 301, '缺尾斜杠先重定向，同一页只有一条地址');
      assert.equal(trailing.headers.get('location'), '/studio/start/?draft=abc', '重定向保留查询参数');

      const ctx = await loadAppContext({ workspace: path.join(dir, 'missing'), cwd: dir });
      const { routeStates } = await import('../../app/registry.ts');
      const state = routeStates(ctx, 'assets.catalog')[0];
      assert.ok(state !== undefined, '资产目录必须声明可静态求值的视图状态');
      const statePage = await fetch(base + `/assets/catalog/${state.id}/`);
      assert.equal(statePage.status, 200, '状态目录按声明参数渲染');
      assert.ok((await statePage.text()).includes(String(Object.values(state.params)[0])), '状态参数进入页面数据');

      const missing = await fetch(base + '/no/such/route/');
      assert.equal(missing.status, 404, '未知路径明确 404，不静默回落到首页');
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});

test('统一应用可按项目切换布局：topnav 主导航落顶栏且无侧栏，Console 保持五区侧栏，非法布局明确 400', async () => {
  await withTemp(async (dir) => {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'missing'), cwd: dir });
    const { renderShellDocument } = await import('../../app/render.ts');
    const topnav = renderShellDocument(ctx, { layoutId: 'topnav', routeId: 'assets.catalog' });
    assert.ok(topnav.includes('data-shell-layout="topnav"'), '顶栏布局应由组合根选中');
    assert.ok(topnav.includes('data-region="header"') && topnav.includes('id="nav-main"'), 'topnav 必须有顶栏主导航');
    assert.ok(topnav.includes('data-region="drawer"') && topnav.includes('id="nav-toggle"'), 'topnav 必须提供窄屏抽屉入口');
    assert.ok(topnav.includes('/assets/topnav-shell.css') && !topnav.includes('/assets/shell.css'), '只加载顶栏布局的壳样式');
    assert.ok(!topnav.includes('kw-rail') && !topnav.includes('kw-tabbar') && !topnav.includes('kw-bottom-wrap'), 'topnav 不应渲染侧栏/标签带/底栏');
    assert.ok(topnav.includes('data-group="nav.assets"'), '资产中心子树挂在主导航菜单中');
    assert.equal(topnav.includes('<nav class="tn-breadcrumb"'), false, '全局主导航下内容区不再重复显示面包屑');

    const consoleHtml = renderShellDocument(ctx, { layoutId: 'console', routeId: 'assets.catalog' });
    assert.ok(consoleHtml.includes('class="kw-shell"') && consoleHtml.includes('class="kw-rail kw-panel"'));
    assert.ok(consoleHtml.includes('/assets/shell.css') && !consoleHtml.includes('/assets/topnav-shell.css'));

    const handle = createAppServer({ workspace: path.join(dir, 'missing'), port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      const page = await fetch(base + '/?layout=topnav&route=assets.catalog');
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.ok(html.includes('data-shell-layout="topnav"') && html.includes('/assets/topnav-shell.css'));
      assert.ok(html.includes('src="/client.js"'), '切换布局不改变客户端入口挂载方式');
      const payload = /__KAIWU_APP__ = (\{.+?\});<\/script>/s.exec(html);
      assert.ok(payload !== null, '切换布局后同样序列化壳模型');
      assert.equal((JSON.parse((payload as RegExpExecArray)[1] as string) as { layout: string }).layout, 'topnav', '壳模型如实带上当前布局');
      const client = await fetch(base + '/client.js');
      assert.equal(client.status, 200, '客户端入口应可加载');
      assert.match(client.headers.get('content-type') ?? '', /javascript/);
      assert.ok((await client.text()).includes('popstate'), '客户端入口接管浏览历史（pushState/popstate）');
      const bad = await fetch(base + '/?layout=no-such-layout');
      assert.equal(bad.status, 400);
      const badHtml = await bad.text();
      assert.ok(badHtml.includes('不支持的布局') && badHtml.includes('console') && badHtml.includes('topnav'));
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});


test('浮层命名空间：给定模块 id 才在该模块里找，错命名空间不得串到别的模块', () => {
  const ctx = { mode: 'local' } as Parameters<typeof renderRoute>[0];
  const fallback = modulePageHtml(renderOverlay(ctx, 'inspector', 'project:missing'));
  assert.equal(fallback.includes('没有找到'), true, '未知资源必须给出明确提示');
  const wrongNamespace = modulePageHtml(renderOverlay(ctx, 'inspector', 'project:missing', 'no-such-module'));
  assert.equal(wrongNamespace.includes('没有找到'), true, '命名空间未命中时不能回落去别的模块抓同名浮层');
});
