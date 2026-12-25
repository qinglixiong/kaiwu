// RB-11 起项目黄金路径：scaffoldProject 产出最小合规骨架并登记启动度量（纯生成，不写真实 projects/）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scaffoldProject, recordStartMetric } from '../src/index.mjs';

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-scaffold-'));
}

test('黄金路径：生成 6 个最小合规文件且模板不含裸错误/占位导入', () => {
  const root = tmpRoot();
  const { id, dir, files } = scaffoldProject({ rootDir: root, id: 'demo-app', title: '演示应用' });
  assert.equal(id, 'demo-app');
  assert.equal(files.length, 6);
  for (const f of files) assert.ok(fs.existsSync(path.join(root, f)), `${f} 应存在`);

  const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  assert.equal(project.id, 'demo-app');
  assert.equal(project.defaultRoute, '/demo-app/business/overview/overview');
  assert.deepEqual(project.systems, ['app-shell', 'host']);

  const server = fs.readFileSync(path.join(dir, 'server.mjs'), 'utf8');
  assert.match(server, /import \{ validationError \} from '#c05';/);
  assert.match(server, /throw validationError\('名称必填'\)/);
  assert.ok(!server.includes('throw new Error('), '动作必须用 C05 错误工厂（R-ERR-01）');
  assert.match(server, /require: \['view', 'business'\]/);
  assert.match(server, /require: \['write', 'business'\]/);

  const view = fs.readFileSync(path.join(dir, 'modules/business/overview/pages/overview/view.mjs'), 'utf8');
  assert.match(view, /from '#a01'/);
  assert.match(view, /createPageModel\(/);

  const t = fs.readFileSync(path.join(dir, 'tests/demo-app.test.mjs'), 'utf8');
  assert.match(t, /from '#shell-config'/);
  assert.match(t, /from '#c05'/);

  const meta = recordStartMetric({ rootDir: root, id: 'demo-app', startedAt: new Date().toISOString(), platformDiffLines: 0 });
  assert.equal(meta.id, 'demo-app');
  assert.ok(Number.isFinite(meta.durationMs));
  fs.rmSync(root, { recursive: true, force: true });
});

test('黄金路径：非法 id 与重复项目拒绝生成', () => {
  const root = tmpRoot();
  assert.throws(() => scaffoldProject({ rootDir: root, id: 'Bad_ID', title: 'x' }), /项目 id 不合规/);
  scaffoldProject({ rootDir: root, id: 'demo-app', title: '演示应用' });
  assert.throws(() => scaffoldProject({ rootDir: root, id: 'demo-app', title: '重复' }), /项目已存在/);
  fs.rmSync(root, { recursive: true, force: true });
});
