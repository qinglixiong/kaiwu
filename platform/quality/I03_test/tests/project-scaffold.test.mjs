// 新项目脚手架测试（J05 模板 + J06 CLI）：生成物合规、systems 自动含 app-shell+host、runtime:host、拒绝覆盖/非法输入。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildProjectFiles, createProject, resolveSystems, resolveRecipeSystems, assertRecipeScaffold } from '../../J06_scripts/脚本/新建项目.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const script = path.join(platformRoot, 'quality/J06_scripts/脚本/新建项目.mjs');
const catalog = JSON.parse(fs.readFileSync(path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));

test('buildProjectFiles：默认生成标准项目骨架，runtime=host，systems 含 app-shell 与 host 且无残留占位符', () => {
  const { manifest, files, autoAdded } = buildProjectFiles({ id: 'demo-shop', title: '示例小店', systems: 'host', catalog });
  assert.equal(autoAdded, true);
  assert.equal(manifest.runtime, 'host');
  assert.deepEqual(manifest.systems, ['app-shell', 'host']);
  assert.equal(manifest.defaultRoute, '/demo-shop/business/main/home');
  const expect = [
    'project.json', 'server.mjs', 'README.md',
    'docs/一页纸.md', 'docs/需求清单.md', 'docs/contracts/demo-shop.openapi.json',
    'modules/business/main/module.json', 'modules/business/main/pages/home/page.json',
    'modules/business/main/pages/home/view.mjs', 'tests/demo-shop.test.mjs',
  ];
  for (const f of expect) assert.ok(files.has(f), `缺生成文件 ${f}`);
  for (const [f, text] of files) assert.ok(!/\{\{[a-zA-Z]+\}\}/.test(text), `${f} 有残留占位符`);
  assert.match(files.get('modules/business/main/pages/home/view.mjs'), /#platform\/app-shell/);
  assert.match(files.get('modules/business/main/pages/home/view.mjs'), /"示例小店 · 首页"/);
  assert.equal(JSON.parse(files.get('docs/contracts/demo-shop.openapi.json')).openapi, '3.1.0');
  assert.match(files.get('docs/一页纸.md'), /projects\/demo-shop\/tests\/demo-shop\.test\.mjs/);
  assert.doesNotMatch(files.get('docs/一页纸.md'), /project\.test\.mjs/);
});

test('resolveSystems：未登记系统报错；模板默认补 app-shell 与 host', () => {
  assert.deepEqual(resolveSystems(undefined, catalog), { systems: ['app-shell', 'host'], autoAdded: true });
  assert.deepEqual(resolveSystems('app-shell', catalog), { systems: ['app-shell', 'host'], autoAdded: true });
  assert.deepEqual(resolveSystems('host', catalog), { systems: ['app-shell', 'host'], autoAdded: true });
  assert.deepEqual(resolveSystems('app-shell,host', catalog), { systems: ['app-shell', 'host'], autoAdded: false });
  assert.throws(() => resolveSystems('host,no-such-system', catalog), /未登记的 System：no-such-system/);
});

test('createProject：程序化入口可被外层命令调用，已存在目录拒绝覆盖', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-scaffold-api-'));
  try {
    const created = createProject({ rootDir: tmp, id: 'demo-api', title: '接口小店', systems: ['host'] });
    assert.equal(created.manifest.runtime, 'host');
    assert.deepEqual(created.manifest.systems, ['app-shell', 'host']);
    assert.equal(created.files.length, 10);
    assert.ok(fs.existsSync(path.join(tmp, 'projects/demo-api/project.json')));
    assert.throws(() => createProject({ rootDir: tmp, id: 'demo-api', title: '重复' }), /拒绝覆盖/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI：--root 临时目录可生成；已存在目录拒绝覆盖且不破坏原文件', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-scaffold-'));
  try {
    const ok = spawnSync(process.execPath, [script, '--id', 'demo-shop', '--title', '示例小店', '--systems', 'host', '--root', tmp], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr || ok.stdout);
    const pj = JSON.parse(fs.readFileSync(path.join(tmp, 'projects/demo-shop/project.json'), 'utf8'));
    assert.equal(pj.runtime, 'host');
    assert.deepEqual(pj.systems, ['app-shell', 'host']);
    const again = spawnSync(process.execPath, [script, '--id', 'demo-shop', '--title', '示例小店', '--root', tmp], { encoding: 'utf8' });
    assert.equal(again.status, 1);
    assert.match(again.stderr, /已存在，拒绝覆盖/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('配方 admin-crud：buildProjectFiles 写入 manifest.recipe，默认 systems=必选（app-shell、host）', () => {
  const { manifest, autoAdded } = buildProjectFiles({ id: 'demo-crud', title: '示例后台', recipe: 'admin-crud', catalog });
  assert.equal(manifest.recipe, 'admin-crud');
  assert.equal(manifest.runtime, 'host');
  assert.equal(autoAdded, false);
  const order = catalog.entities.filter((e) => e.kind === 'System').map((e) => e.metadata.name);
  assert.deepEqual(manifest.systems, order.filter((s) => ['app-shell', 'host'].includes(s)));
});

test('配方 admin-crud：追加可选系统 data 成功并按 catalog 序排列，且写入 systemReservations 避免未使用门禁报错', () => {
  const { manifest } = buildProjectFiles({ id: 'demo-crud2', title: '示例后台2', recipe: 'admin-crud', systems: 'data', catalog });
  assert.equal(manifest.recipe, 'admin-crud');
  const order = catalog.entities.filter((e) => e.kind === 'System').map((e) => e.metadata.name);
  assert.deepEqual(manifest.systems, order.filter((s) => ['app-shell', 'host', 'data'].includes(s)));
  assert.equal(typeof manifest.systemReservations?.data, 'string');
  assert.match(manifest.systemReservations.data, /配方 admin-crud 预选能力/);
  assert.equal(manifest.systemReservations?.['app-shell'], undefined);
  assert.equal(manifest.systemReservations?.host, undefined);
});

test('配方 admin-crud：默认必选不含未使用系统，不产生多余 systemReservations', () => {
  const { manifest } = buildProjectFiles({ id: 'demo-crud3', title: '示例后台3', recipe: 'admin-crud', catalog });
  assert.equal(manifest.systemReservations, undefined);
});

test('配方 admin-crud：追加非可选系统 integration 被拒并列出允许的可选项', () => {
  assert.throws(
    () => buildProjectFiles({ id: 'demo-bad', title: '坏', recipe: 'admin-crud', systems: 'integration', catalog }),
    /不允许追加系统：integration[\s\S]*iam、contracts、resource-engine、data、cross-cutting/,
  );
});

test('配方：未知 id 报错并列可用配方；非 host/非默认装配 scaffold 明确不支持', () => {
  assert.throws(() => buildProjectFiles({ id: 'demo-x', title: 'x', recipe: 'nope', catalog }), /未知配方：nope/);
  assert.throws(
    () => assertRecipeScaffold({ id: 'fake', scaffold: { runtime: 'standalone', shell: 'console', appearance: 'standard' } }),
    /standalone["']?\s*暂不支持/,
  );
  assert.throws(
    () => assertRecipeScaffold({ id: 'fake', scaffold: { runtime: 'host', shell: 'cooladmin', appearance: 'standard' } }),
    /仅支持 console\/standard/,
  );
});

test('resolveRecipeSystems：必选幂等、可选追加、越界拒绝', () => {
  const recipe = { id: 'r', requiredSystems: ['app-shell', 'host'], optionalSystems: ['data'] };
  assert.deepEqual(resolveRecipeSystems(recipe, undefined, catalog), ['app-shell', 'host']);
  assert.deepEqual(resolveRecipeSystems(recipe, 'app-shell,data', catalog), ['app-shell', 'data', 'host']);
  assert.throws(() => resolveRecipeSystems(recipe, 'integration', catalog), /不允许追加系统：integration/);
});

test('CLI --recipe：临时目录生成 manifest.recipe/systems；越界追加退出 1', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-scaffold-recipe-'));
  try {
    const ok = spawnSync(process.execPath, [script, '--id', 'demo-recipe', '--title', '配方示例', '--recipe', 'admin-crud', '--systems', 'data', '--root', tmp], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr || ok.stdout);
    const pj = JSON.parse(fs.readFileSync(path.join(tmp, 'projects/demo-recipe/project.json'), 'utf8'));
    assert.equal(pj.recipe, 'admin-crud');
    assert.ok(pj.systems.includes('data'));
    assert.ok(pj.systems.includes('app-shell'));
    assert.ok(pj.systems.includes('host'));
    assert.equal(typeof pj.systemReservations?.data, 'string');
    assert.match(pj.systemReservations.data, /配方 admin-crud 预选能力/);
    const bad = spawnSync(process.execPath, [script, '--id', 'demo-bad', '--title', '坏', '--recipe', 'admin-crud', '--systems', 'integration', '--root', tmp], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /不允许追加系统：integration/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
