import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  approveStudioEntries,
  buildBaselinePlan,
  createStudioDraft,
  createStudioProject,
  createStudioProjectFromDraft,
  draftPath,
  listStudioDrafts,
  loadStudioProjects,
  planFromManifest,
  planStudioContext,
  readStudioDraft,
  replaceDraftPlan,
  validateStudioContext,
  validateStudioPlan,
  writeStudioContext,
  writeStudioDraft,
  type StudioPlan,
} from '../../studio/core.ts';
import { createStudioServer } from '../../studio/server.ts';
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace } from '../../../tooling/workspace/manager/workspace.ts';

installPlatformPorts();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');

function withTemp(fn: (dir: string) => Promise<void>): Promise<void> {
  return (async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-studio-embedded-')));
    try {
      await fn(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  })();
}

test('embedded Studio plans unapproved context and only explicit approval creates approved decisions', () => {
  const context = planStudioContext('我想做一个个人博客官网，展示文章并支持搜索', { name: 'my-blog', now: '2026-12-27T04:00:00Z' });
  assert.equal(validateStudioContext(context).length, 0);
  assert.equal(context.entries.some((entry) => entry.kind === 'approved-decision'), false);
  assert.equal(context.entries.some((entry) => entry.approvedBy !== undefined), false);
  assert.match(context.entries.find((entry) => entry.id === 'suggestion-template')?.statement ?? '', /建议模板：static-site/);
  assert.throws(() => approveStudioEntries(context, [], 'Owner'), /至少选择/);
  assert.throws(() => approveStudioEntries(context, ['suggestion-template'], '  '), /批准人/);
  const approved = approveStudioEntries(context, ['suggestion-template', 'requirement-raw'], 'Demo Owner');
  assert.equal(approved.entries.find((entry) => entry.id === 'suggestion-template')?.kind, 'approved-decision');
  assert.equal(approved.entries.find((entry) => entry.id === 'suggestion-template')?.approvedBy, 'Demo Owner');
  assert.equal(approved.entries.find((entry) => entry.id === 'suggestion-feature-1')?.status, 'open');
  assert.throws(() => approveStudioEntries(approved, ['task-first-slice'], 'Owner'), /不可批准/);
});

test('embedded Studio creates a real project in a local workspace and discovers it back', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'Studio WS', cwd: dir });
    const planned = planStudioContext('我想做一个个人博客官网，展示文章并支持搜索', { name: 'studio-blog' });
    const approved = approveStudioEntries(planned, ['suggestion-template', 'requirement-raw', 'suggestion-feature-1'], 'Local User');
    const created = await createStudioProject({ workspaceRoot: workspace.rootPath, context: approved, name: 'studio-blog' });
    assert.equal(created.project.memberId, 'studio-blog');
    assert.equal(fs.existsSync(path.join(created.project.rootPath, 'kaiwu.project.json')), true);
    assert.equal(fs.existsSync(path.join(created.project.rootPath, '.git')), true);
    const saved = JSON.parse(fs.readFileSync(path.join(created.project.rootPath, 'project-context.json'), 'utf8'));
    assert.equal(saved.projectId, created.project.manifest.projectId);
    assert.equal(validateStudioContext(saved).length, 0);
    const discovered = await loadStudioProjects(workspace.rootPath);
    assert.equal(discovered.length, 1);
    assert.equal(discovered[0]?.memberId, 'studio-blog');
    assert.equal(discovered[0]?.context?.projectId, created.project.manifest.projectId);
    await assert.rejects(
      createStudioProject({ workspaceRoot: workspace.rootPath, context: planned, name: 'unapproved' }),
      /没有任何已批准决策/,
    );
  });
});

test('Studio 规划端口：可注入定制实现；替换规划会清理失效里程碑且不重复登记任务', async () => {
  const base = buildBaselinePlan('做一个带检索的文章站', 'static-site');
  const custom: StudioPlan = {
    ...base,
    source: 'ai',
    milestones: [
      { id: 'step-one', title: '数据骨架', slice: '建立文章模型。', acceptance: '模型用例通过。' },
      { id: 'step-two', title: '检索', slice: '实现检索。', acceptance: '检索用例通过。' },
    ],
  };
  const draft = createStudioDraft('做一个带检索的文章站', { name: 'proposer-demo', proposer: { propose: () => custom } });
  assert.equal(draft.plan.source, 'ai');
  assert.equal(draft.plan.milestones.length, 2);
  assert.ok(draft.context.entries.some((entry) => entry.id === 'task-step-one'));

  const replaced = replaceDraftPlan(draft, {
    ...custom,
    milestones: [
      { id: 'step-two', title: '检索', slice: '实现关键词检索。', acceptance: '检索用例全部通过。' },
      { id: 'step-three', title: '联调', slice: '串联流程。', acceptance: '端到端通过。' },
    ],
  });
  assert.equal(replaced.plan.milestones.length, 2);
  assert.equal(replaced.context.entries.some((entry) => entry.id === 'task-step-one'), false, '失效里程碑的任务应清理');
  assert.equal(replaced.context.acceptance.some((item) => item.id === 'acc-step-one'), false, '失效里程碑的待验收条目应清理');
  assert.equal(replaced.context.entries.find((entry) => entry.id === 'task-step-two')?.statement, '检索：实现关键词检索。');
  assert.ok(replaced.context.entries.some((entry) => entry.id === 'task-step-three'));

  assert.throws(() => replaceDraftPlan(draft, { ...custom, source: 'baseline' }), /必须声明 source: "ai"/);
});

test('embedded Studio server renders dashboard, capabilities, draft approval and created project', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'HTTP WS', cwd: dir });
    const handle = createStudioServer({ workspace: workspace.rootPath, port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      const home = await fetch(base + '/');
      assert.equal(home.status, 200);
      assert.match(await home.text(), /Kaiwu Studio/);

      const health = await (await fetch(base + '/api/health')).json() as { ok: boolean; embedded: boolean };
      assert.equal(health.ok, true);
      assert.equal(health.embedded, true);

      const capabilities = await (await fetch(base + '/capabilities?q=button')).text();
      assert.match(capabilities, /button/);

      const plan = await fetch(base + '/plan', {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ requirement: '我想做一个个人博客官网，展示文章并支持搜索', name: 'http-blog', template: 'static-site' }),
      });
      assert.equal(plan.status, 303);
      const draftLocation = plan.headers.get('location') ?? '';
      assert.equal(draftLocation, '/drafts/http-blog');

      const draft = await (await fetch(base + draftLocation)).text();
      assert.match(draft, /显式批准并创建项目/);
      assert.match(draft, /分步推演/);
      assert.match(draft, /第 1 步/);
      assert.match(draft, /未开工/);
      assert.match(draft, /待验收/);
      assert.match(draft, /Studio 基线模板切片/);
      assert.doesNotMatch(draft, /approved-decision \/ approved/);

      const approved = await fetch(base + '/drafts/http-blog/approve', {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams([['ids', 'suggestion-template'], ['ids', 'requirement-raw'], ['approvedBy', 'HTTP User'], ['template', 'static-site']]),
      });
      assert.equal(approved.status, 303, await approved.text());
      const projectLocation = approved.headers.get('location') ?? '';
      assert.match(projectLocation, /^\/projects\/http-blog$/);

      const project = await (await fetch(base + projectLocation)).text();
      assert.match(project, /http-blog/);
      assert.match(project, /已批准/);
      assert.equal(fs.existsSync(path.join(workspace.rootPath, 'projects/http-blog/kaiwu.project.json')), true);
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});

test('embedded Studio plan-first: draft carries validated technical plan, approval gates creation, custom plan writes real structure', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'Plan WS', cwd: dir });
    const draft = createStudioDraft('我想做一个个人博客官网，展示文章并支持搜索', { name: 'plan-blog', template: 'static-site' });
    assert.equal(draft.schema, 'kaiwu.studio-draft/1');
    assert.equal(validateStudioPlan(draft.plan).length, 0);
    assert.ok(draft.plan.modules.length >= 2);
    assert.ok(draft.plan.directories.some((item) => item.path.startsWith('src/modules/')));
    assert.ok(draft.plan.milestones.length >= 1);
    assert.equal(draft.context.entries.some((entry) => entry.id === 'task-slice-1'), true);
    assert.equal(draft.context.acceptance.some((item) => item.id === 'acc-slice-1'), true);

    const draftFile = draftPath(workspace.rootPath, draft.name);
    writeStudioDraft(draftFile, draft);
    assert.equal(readStudioDraft(draftFile)?.plan.modules.length, draft.plan.modules.length);
    assert.equal(listStudioDrafts(workspace.rootPath).length, 1);
    await assert.rejects(createStudioProjectFromDraft({ workspaceRoot: workspace.rootPath, draft }), /尚未由用户显式批准/);

    const customPlan: StudioPlan = {
      ...draft.plan,
      source: 'ai',
      summary: '面向个人作者的文章发布与阅读站点，先完成文章目录与详情。',
      modules: [{ id: 'articles', name: '文章模块', responsibility: '文章目录、详情与发布入口。', directory: 'src/modules/articles', entrypoint: 'src/modules/articles/index.ts' }],
      directories: [{ path: 'src/modules/articles', purpose: '文章业务模块' }, { path: 'tests', purpose: '行为测试' }],
    };
    const customDraft = createStudioDraft('我想做一个个人博客官网，展示文章并支持搜索', { name: 'custom-blog', template: 'static-site', plan: customPlan });
    const approved = approveStudioEntries(customDraft.context, ['suggestion-template', 'requirement-raw'], 'Plan Owner');
    writeStudioDraft(draftPath(workspace.rootPath, customDraft.name), { ...customDraft, context: approved });
    const created = await createStudioProjectFromDraft({ workspaceRoot: workspace.rootPath, draft: { ...customDraft, context: approved } });
    const root = created.project.rootPath;
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'kaiwu.project.json'), 'utf8')) as { modules: Array<{ moduleId: string }>; metadata: Record<string, { plan?: StudioPlan }> };
    assert.deepEqual(manifest.modules.map((mod) => mod.moduleId), ['articles']);
    assert.equal(manifest.metadata['kaiwu.studio']?.plan?.source, 'ai');
    assert.equal(planFromManifest(created.project.manifest)?.summary.includes('文章发布'), true);
    assert.equal(fs.existsSync(path.join(root, 'src/modules/articles/index.ts')), true);
    assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /先规划后编码/);
    assert.equal(fs.existsSync(draftPath(workspace.rootPath, customDraft.name)), false);
    const check = spawnSync(process.execPath, ['check.ts'], { cwd: root, encoding: 'utf8' });
    assert.equal(check.status, 0, check.stderr + check.stdout);
    const build = spawnSync(process.execPath, ['build.ts'], { cwd: root, encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr + build.stdout);
    assert.equal(fs.existsSync(path.join(root, 'dist/modules/articles/index.mjs')), true);

    const invalidPlan = { ...customPlan, modules: [] };
    assert.ok(validateStudioPlan(invalidPlan).some((error) => error.includes('modules')));
    assert.throws(() => createStudioDraft('博客', { name: 'bad-plan', template: 'static-site', plan: invalidPlan }), /技术规划不合法/);
  });
});

test('embedded Studio keeps legacy raw project-context drafts readable with a baseline plan', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'legacy-ws'), name: 'Legacy WS', cwd: dir });
    const context = planStudioContext('我想做一个个人博客官网，展示文章并支持搜索', { name: 'legacy-blog' });
    const file = draftPath(workspace.rootPath, 'legacy-blog');
    writeStudioContext(file, context);
    const draft = readStudioDraft(file);
    assert.ok(draft);
    assert.equal(draft?.schema, 'kaiwu.studio-draft/1');
    assert.equal(draft?.template, 'static-site');
    assert.equal(validateStudioPlan(draft?.plan).length, 0);
  });
});

test('root kaiwu.ts routes studio --help without starting a server', () => {
  const result = spawnSync(process.execPath, [path.join(REPO_ROOT, 'kaiwu.ts'), 'studio', '--help'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Kaiwu Studio/);
  assert.match(result.stdout, /--workspace/);
});
