/**
 * C05 项目壳声明单测：缺省走默认套（原无头五区外壳 console + 标准设计 standard）；
 * 项目可在 project.json 自选 shell / appearance，发现器原样带给宿主。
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
    makeProject(root, 'custom', { shell: 'cooladmin', appearance: 'admin-blue' });
    const { projects, errors } = discoverProjects(root);
    assert.deepEqual(errors, []);
    const byId = new Map(projects.map((p) => [p.id, p]));
    assert.equal(byId.get('plain').shell, 'console');
    assert.equal(byId.get('plain').appearance, 'standard');
    assert.equal(byId.get('custom').shell, 'cooladmin');
    assert.equal(byId.get('custom').appearance, 'admin-blue');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
