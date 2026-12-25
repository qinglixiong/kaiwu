/**
 * C05 项目壳声明单测：缺省走默认壳/默认主题（shell.config.mjs design.shell / design.theme，回落 console / standard）；
 * 项目可在 project.json 自选 shell / theme，发现器原样带给宿主；旧 appearance 字段不再读取。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverProjects } from '../src/app/discover.mjs';

function makeProject(root, id, manifest) {
  const dir = path.join(root, id);
  fs.mkdirSync(path.join(dir, 'modules/business/m/pages/p'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ id, title: id, ...manifest }));
  fs.writeFileSync(path.join(dir, 'server.mjs'), 'export const seed = {};\n');
  fs.writeFileSync(path.join(dir, 'modules/business/m/module.json'), JSON.stringify({ id: 'm', title: '模块' }));
  fs.writeFileSync(path.join(dir, 'modules/business/m/pages/p/page.json'), JSON.stringify({ title: '页' }));
  fs.writeFileSync(path.join(dir, 'modules/business/m/pages/p/view.mjs'), 'export default () => null;\n');
}

test('壳声明：缺省套为 console / standard，项目声明可覆盖', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-shell-'));
  try {
    makeProject(root, 'plain', {});
    makeProject(root, 'custom', { shell: 'cooladmin', theme: 'admin-blue' });
    const { projects, errors } = discoverProjects(root);
    assert.deepEqual(errors, []);
    const byId = new Map(projects.map((p) => [p.id, p]));
    assert.equal(byId.get('plain').shell, 'console');
    assert.equal(byId.get('plain').theme, 'standard');
    assert.equal(byId.get('custom').shell, 'cooladmin');
    assert.equal(byId.get('custom').theme, 'admin-blue');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('壳声明：未指定时取 shell.config.mjs 的 design.shell / design.theme；旧 appearance 字段忽略不读', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-shell-'));
  try {
    makeProject(root, 'legacy', { appearance: 'admin-blue' });
    makeProject(root, 'cfg-default', {});
    const config = { design: { shell: 'cooladmin', theme: 'cockpit' } };
    const { projects, errors } = discoverProjects(root, config);
    assert.deepEqual(errors, []);
    const byId = new Map(projects.map((p) => [p.id, p]));
    assert.equal(byId.get('cfg-default').shell, 'cooladmin');
    assert.equal(byId.get('cfg-default').theme, 'cockpit');
    // 兼容期旧 appearance 字段被忽略：回落配置默认主题，不把 appearance 带进视图
    assert.equal(byId.get('legacy').theme, 'cockpit');
    assert.equal(byId.get('legacy').appearance, undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
