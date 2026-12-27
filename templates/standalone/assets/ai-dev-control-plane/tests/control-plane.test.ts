import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  REGISTRY_FILE,
  REGISTRY_SCHEMA,
  VIEW_SCHEMA,
  buildView,
  checkRegistry,
  loadRegistry,
  main,
  matchTopics,
  parseCli,
} from '../tools/control-plane.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = path.resolve(HERE, '..');
const CLI = path.join(ASSET_ROOT, 'tools', 'control-plane.ts');
const TEMPLATE = JSON.parse(fs.readFileSync(path.join(ASSET_ROOT, 'registry.template.json'), 'utf8')) as Record<string, unknown>;

function makeProject(registry: unknown, extraFiles: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-product-control-plane-'));
  fs.writeFileSync(path.join(root, 'README.md'), '# 样例产品\n');
  fs.writeFileSync(path.join(root, 'kaiwu.project.json'), JSON.stringify({ schema: 'kaiwu.project/1' }));
  fs.writeFileSync(path.join(root, 'project-context.json'), JSON.stringify({ schema: 'kaiwu.project-context/1' }));
  for (const [rel, content] of Object.entries(extraFiles)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  if (registry !== null) fs.writeFileSync(path.join(root, REGISTRY_FILE), JSON.stringify(registry, null, 2));
  return root;
}

function templateRegistry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...structuredClone(TEMPLATE), ...overrides };
}

function runCliAt(cli: string, cwd: string, args: string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', cli, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function runCli(cwd: string, args: string[]): { status: number; stdout: string; stderr: string } {
  return runCliAt(CLI, cwd, args);
}

test('模板登记表在最小产品夹具上通过校验，并按任务命中唯一权威', () => {
  const root = makeProject(templateRegistry());
  assert.deepEqual(checkRegistry(root), []);
  const { registry } = loadRegistry(root);
  assert.ok(registry);
  assert.equal(registry!.schema, REGISTRY_SCHEMA);
  assert.equal(registry!.topics.length, 3);
  const matched = matchTopics(registry!, '按构建命令与目录契约改造部署');
  assert.equal(matched[0]?.id, 'project-declaration');
  assert.equal(matched[0]?.owner, 'kaiwu.project.json');
  const { view, errors } = buildView(root, '实现登录需求并写验收');
  assert.deepEqual(errors, []);
  assert.ok(view);
  assert.equal(view!.schema, VIEW_SCHEMA);
  assert.equal(view!.matched[0]?.id, 'project-context');
  assert.ok(view!.nextSteps.length >= 3);
});

test('CLI：--task 输出命中 owner，--check 通过，--json 可解析', () => {
  const root = makeProject(templateRegistry());
  const task = runCli(root, ['--task', '调整构建命令']);
  assert.equal(task.status, 0, task.stderr);
  assert.match(task.stdout, /kaiwu\.project\.json/);
  assert.match(task.stdout, /下一步/);
  const check = runCli(root, ['--check']);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /主题权威登记表通过/);
  const json = runCli(root, ['--task', '产品目标与定位', '--json']);
  assert.equal(json.status, 0, json.stderr);
  const parsed = JSON.parse(json.stdout) as { schema: string; matched: Array<{ id: string }> };
  assert.equal(parsed.schema, VIEW_SCHEMA);
  assert.equal(parsed.matched[0]?.id, 'product-goal');
});

test('缺少登记表：--check 与 --task 都以退出码 1 失败并给出修复提示', () => {
  const root = makeProject(null);
  const check = runCli(root, ['--check']);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /缺少主题权威登记表/);
  assert.match(check.stderr, /registry\.template\.json/);
  const task = runCli(root, ['--task', '任意任务']);
  assert.equal(task.status, 1);
});

test('登记表反例：owner 缺失、越界路径、重复 id、非法状态、contested 缺说明都会被拦截', () => {
  const missingOwner = makeProject(templateRegistry({
    topics: [{ id: 'goal', title: '目标', status: 'accepted', owner: 'docs/missing.md' }],
  }));
  assert.ok(checkRegistry(missingOwner).some((error) => error.includes('docs/missing.md')));

  const unsafe = makeProject(templateRegistry({
    topics: [{ id: 'goal', title: '目标', status: 'accepted', owner: '../outside.md' }],
  }));
  assert.ok(checkRegistry(unsafe).some((error) => error.includes('安全路径')));

  const badTopics = makeProject(templateRegistry({
    topics: [
      { id: 'goal', title: '目标 A', status: 'accepted', owner: 'README.md' },
      { id: 'goal', title: '目标 B', status: 'done', owner: 'README.md' },
      { id: 'broken', title: '冲突主题', status: 'contested', owner: 'README.md' },
    ],
  }));
  const errors = checkRegistry(badTopics);
  assert.ok(errors.some((error) => error.includes('重复：goal')));
  assert.ok(errors.some((error) => error.includes('必须写 conflict')));
  assert.ok(errors.some((error) => error.includes('status 必须是')));
});

test('非权威材料与待裁决项：路径必须存在、kind 封闭、pending 进入上下文视图', () => {
  const valid = makeProject(templateRegistry({
    nonAuthoritative: [{ path: 'notes/audit.md', kind: 'planning-snapshot' }],
    pending: [{ id: 'p1', summary: '两种方案待裁决', refs: ['notes/audit.md'] }],
  }), { 'notes/audit.md': '# 审计快照\n' });
  assert.deepEqual(checkRegistry(valid), []);
  const { view } = buildView(valid, null);
  assert.equal(view!.pending.length, 1);
  assert.equal(view!.pending[0]?.id, 'p1');

  const bad = makeProject(templateRegistry({
    nonAuthoritative: [{ path: 'notes/none.md', kind: 'unknown-kind' }],
  }));
  const errors = checkRegistry(bad);
  assert.ok(errors.some((error) => error.includes('notes/none.md')));
  assert.ok(errors.some((error) => error.includes('nonAuthoritative[0].kind')));
});

test('parseCli：未知参数与缺值返回错误而不是抛异常', () => {
  assert.match(parseCli(['--task']).error ?? '', /需要参数值/);
  assert.match(parseCli(['--nope']).error ?? '', /未知参数/);
  assert.equal(parseCli(['--help']).help, true);
  const root = makeProject(templateRegistry());
  assert.equal(main(['--check', '--root', root]), 0);
  assert.equal(main(['--check', '--root', path.join(root, 'missing-root')]), 1);
});

test('拷贝-删除后零残留：资产目录删除不影响产品根登记表与文档', () => {
  const root = makeProject(templateRegistry());
  const installed = path.join(root, 'assets', 'ai-dev-control-plane');
  fs.cpSync(ASSET_ROOT, installed, { recursive: true });
  const installedCli = path.join(installed, 'tools', 'control-plane.ts');
  const installedCheck = runCliAt(installedCli, root, ['--check']);
  assert.equal(installedCheck.status, 0, installedCheck.stderr);
  const installedTask = runCliAt(installedCli, root, ['--task', '产品目标']);
  assert.equal(installedTask.status, 0, installedTask.stderr);
  assert.match(installedTask.stdout, /README\.md/);
  fs.rmSync(installed, { recursive: true, force: true });
  assert.equal(fs.existsSync(installed), false);
  assert.equal(fs.existsSync(path.join(root, REGISTRY_FILE)), true);
  assert.equal(fs.existsSync(path.join(root, 'README.md')), true);
});