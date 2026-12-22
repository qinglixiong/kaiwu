// 黄金路径配方门禁测试（R-ARCH-13）：检查配方.mjs 纯函数 + 三条真实配方通过 + 主进程退出码。
// 运行：node --test platform/quality/I03_test/tests/recipes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  validateRecipes,
  validateRecipe,
  validateProjectRecipe,
  scanProjects,
  satisfiesCaret,
} from '../../../governance/J03_rules/门禁/检查配方.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const recipesFile = path.join(platformRoot, 'governance/J05_assets/recipes/recipes.json');
const catalogFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json');
const gateScript = path.join(platformRoot, 'governance/J03_rules/门禁/检查配方.mjs');
const recipesData = JSON.parse(fs.readFileSync(recipesFile, 'utf8'));
const catalogData = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
const catalogSystems = new Map(
  catalogData.entities.filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e]),
);
const defaultIsDirectory = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

function makeCtx(over = {}) {
  return {
    repoRoot,
    catalogSystems,
    exists: fs.existsSync,
    isDirectory: defaultIsDirectory,
    readJson: (p) => JSON.parse(fs.readFileSync(p, 'utf8')),
    ...over,
  };
}

function baseRecipe(over = {}) {
  return {
    id: 'demo-recipe',
    version: '1.0.0',
    title: '演示配方',
    description: '门禁单测合成配方',
    whenToUse: ['用于单元测试的场景'],
    scaffold: { runtime: 'host', shell: 'console', appearance: 'standard' },
    requiredSystems: ['app-shell', 'host'],
    optionalSystems: ['data'],
    versions: { 'app-shell': '^1.0.0', host: '^1.0.0', data: '^1.0.0' },
    examples: ['projects/storefront'],
    ...over,
  };
}

test('真实数据：三条配方 + 全部项目扫描，validateRecipes 零错误', () => {
  const projects = scanProjects(repoRoot);
  assert.ok(projects.some((p) => p.id === 'cockpit'));
  const errors = validateRecipes({ recipesData, catalogData, repoRoot, projects });
  assert.deepEqual(errors, []);
});

test('真实数据：三条配方逐条 validateRecipe 均通过', () => {
  const ctx = makeCtx();
  for (const r of recipesData.recipes) assert.deepEqual(validateRecipe(r, ctx), []);
});

test('satisfiesCaret：^1.0.0 语义为 >=1.0.0 <2.0.0', () => {
  assert.equal(satisfiesCaret('^1.0.0', '1.0.0'), true);
  assert.equal(satisfiesCaret('^1.0.0', '1.9.9'), true);
  assert.equal(satisfiesCaret('^1.0.0', '2.0.0'), false);
  assert.equal(satisfiesCaret('^0.2.3', '0.2.9'), true);
  assert.equal(satisfiesCaret('^0.2.3', '0.3.0'), false);
  assert.equal(satisfiesCaret('^0.0.3', '0.0.3'), true);
  assert.equal(satisfiesCaret('^0.0.3', '0.0.4'), false);
  assert.equal(satisfiesCaret('1.0.0', '1.0.0'), false);
});

test('门禁主进程：node 检查配方.mjs 退出 0（含 README 投影一致性）', () => {
  const r = spawnSync(process.execPath, [gateScript], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /配方检查通过/);
});

test('schema 错误与空配方数组被拦', () => {
  const errors = validateRecipes({ recipesData: { schema: 'wrong/1', recipes: [] }, catalogData, repoRoot, projects: [] });
  assert.ok(errors.some((e) => /schema 应为 kaiwu\.recipes\/1/.test(e)));
  assert.ok(errors.some((e) => /recipes 数组或为空/.test(e)));
});

test('配方 id 重复被拦', () => {
  const data = { schema: 'kaiwu.recipes/1', recipes: [baseRecipe(), baseRecipe({ title: '第二条' })] };
  const errors = validateRecipes({ recipesData: data, catalogData, repoRoot, projects: [] });
  assert.ok(errors.some((e) => /配方 id 重复：demo-recipe/.test(e)));
});

test('字段完整性：坏 id、坏 version、空 title/description、空 whenToUse 均被拦', () => {
  const ctx = makeCtx();
  assert.ok(validateRecipe(baseRecipe({ id: 'Bad_Id' }), ctx).some((e) => /kebab-case/.test(e)));
  assert.ok(validateRecipe(baseRecipe({ version: '1.0' }), ctx).some((e) => /SemVer/.test(e)));
  assert.ok(validateRecipe(baseRecipe({ title: '  ' }), ctx).some((e) => /title 不能为空/.test(e)));
  assert.ok(validateRecipe(baseRecipe({ description: '' }), ctx).some((e) => /description 不能为空/.test(e)));
  assert.ok(validateRecipe(baseRecipe({ whenToUse: [] }), ctx).some((e) => /whenToUse/.test(e)));
});

test('scaffold：非法 runtime 与不存在的 shell/appearance 目录被拦', () => {
  const ctx = makeCtx();
  assert.ok(validateRecipe(baseRecipe({ scaffold: { runtime: 'browser', shell: 'console', appearance: 'standard' } }), ctx).some((e) => /runtime 只允许/.test(e)));
  const ctxMissingShell = makeCtx({ isDirectory: (p) => (p.includes('shells/console') ? false : defaultIsDirectory(p)) });
  assert.ok(validateRecipe(baseRecipe(), ctxMissingShell).some((e) => /scaffold\.shell/.test(e)));
  const ctxMissingTheme = makeCtx({ isDirectory: (p) => (p.includes('themes/standard') ? false : defaultIsDirectory(p)) });
  assert.ok(validateRecipe(baseRecipe(), ctxMissingTheme).some((e) => /scaffold\.appearance/.test(e)));
});

test('系统：非 production/runtime 系统、必选可选相交被拦', () => {
  const fakeCatalog = {
    entities: [
      ...catalogData.entities,
      { kind: 'System', metadata: { name: 'exp-sys' }, spec: { lifecycle: 'experimental', consumption: 'runtime', version: '0.1.0' } },
    ],
  };
  const ctx = makeCtx({ catalogSystems: new Map(fakeCatalog.entities.filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e])) });
  const bad = baseRecipe({ requiredSystems: ['app-shell', 'exp-sys'], versions: { 'app-shell': '^1.0.0', 'exp-sys': '^0.1.0' } });
  assert.ok(validateRecipe(bad, ctx).some((e) => /production 且 consumption=runtime/.test(e)));
  const overlap = baseRecipe({ optionalSystems: ['host'] });
  assert.ok(validateRecipe(overlap, makeCtx()).some((e) => /不得相交/.test(e)));
});

test('版本：键集合不符、非 ^x.y.z、不满足 catalog 当前版本均被拦', () => {
  const ctx = makeCtx();
  const missing = baseRecipe({ versions: { 'app-shell': '^1.0.0', host: '^1.0.0' } });
  assert.ok(validateRecipe(missing, ctx).some((e) => /versions 缺系统 data/.test(e)));
  const extra = baseRecipe({ versions: { 'app-shell': '^1.0.0', host: '^1.0.0', data: '^1.0.0', 'cross-cutting': '^1.0.0' } });
  assert.ok(validateRecipe(extra, ctx).some((e) => /不在 required∪optional/.test(e)));
  const badRange = baseRecipe({ versions: { 'app-shell': '1.0.0', host: '^1.0.0', data: '^1.0.0' } });
  assert.ok(validateRecipe(badRange, ctx).some((e) => /须为 \^x\.y\.z/.test(e)));
  const fakeCatalog = {
    entities: catalogData.entities.map((e) => (e.kind === 'System' && e.metadata.name === 'app-shell'
      ? { ...e, spec: { ...e.spec, version: '2.0.0' } }
      : e)),
  };
  const ctxV2 = makeCtx({ catalogSystems: new Map(fakeCatalog.entities.filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e])) });
  assert.ok(validateRecipe(baseRecipe(), ctxV2).some((e) => /不满足 catalog 当前 spec\.version/.test(e)));
});

test('示例：路径不存在、无项目目录、runtime 不一致、systems 未覆盖必选均被拦', () => {
  const ctx = makeCtx();
  const missingPath = baseRecipe({ examples: ['projects/no-such-recipe-example'] });
  assert.ok(validateRecipe(missingPath, ctx).some((e) => /示例路径不存在/.test(e)));
  const noProject = baseRecipe({ examples: ['package.json'] });
  assert.ok(validateRecipe(noProject, ctx).some((e) => /至少一个是含 project\.json 的项目目录/.test(e)));
  const ctxRuntime = makeCtx({
    exists: (p) => (p.endsWith('fake-proj') || p.endsWith('fake-proj/project.json') ? true : fs.existsSync(p)),
    isDirectory: (p) => (p.endsWith('fake-proj') ? true : defaultIsDirectory(p)),
    readJson: (p) => (p.endsWith('project.json')
      ? { runtime: 'standalone', systems: ['app-shell', 'host'] }
      : JSON.parse(fs.readFileSync(p, 'utf8'))),
  });
  assert.ok(validateRecipe(baseRecipe({ examples: ['fake-proj'] }), ctxRuntime).some((e) => /runtime=standalone 与配方/.test(e)));
  const ctxSystems = makeCtx({
    exists: (p) => (p.endsWith('fake-proj') || p.endsWith('fake-proj/project.json') ? true : fs.existsSync(p)),
    isDirectory: (p) => (p.endsWith('fake-proj') ? true : defaultIsDirectory(p)),
    readJson: (p) => (p.endsWith('project.json')
      ? { runtime: 'host', systems: ['app-shell'] }
      : JSON.parse(fs.readFileSync(p, 'utf8'))),
  });
  assert.ok(validateRecipe(baseRecipe({ examples: ['fake-proj'] }), ctxSystems).some((e) => /未覆盖必选系统.*host/.test(e)));
});

test('项目一致性：未知 recipe、runtime 不一致、缺必选、超出必选＋可选均被拦；合规项目通过', () => {
  const recipe = recipesData.recipes[0]; // admin-crud
  assert.deepEqual(validateProjectRecipe({ id: 'p', manifest: { recipe: 'nope' } }, undefined), [
    'projects/p：project.json.recipe="nope" 不存在于 recipes.json',
  ]);
  const badRuntime = { id: 'p', manifest: { recipe: 'admin-crud', runtime: 'standalone', systems: ['app-shell', 'host'] } };
  assert.ok(validateProjectRecipe(badRuntime, recipe).some((e) => /runtime=standalone 与配方/.test(e)));
  const missingReq = { id: 'p', manifest: { recipe: 'admin-crud', runtime: 'host', systems: ['app-shell'] } };
  assert.ok(validateProjectRecipe(missingReq, recipe).some((e) => /缺配方 admin-crud 必选系统 host/.test(e)));
  const outOfUnion = { id: 'p', manifest: { recipe: 'admin-crud', runtime: 'host', systems: ['app-shell', 'host', 'integration'] } };
  assert.ok(validateProjectRecipe(outOfUnion, recipe).some((e) => /必选＋可选之外的系统：integration/.test(e)));
  const ok = { id: 'p', manifest: { recipe: 'admin-crud', runtime: 'host', systems: ['app-shell', 'host', 'data'] } };
  assert.deepEqual(validateProjectRecipe(ok, recipe), []);
});

test('validateRecipes 注入项目：带 recipe 的坏项目进入总错误，合规项目不报错', () => {
  const projects = [
    { id: 'good', manifest: { recipe: 'admin-crud', runtime: 'host', systems: ['app-shell', 'host'] } },
    { id: 'bad', manifest: { recipe: 'admin-crud', runtime: 'host', systems: ['app-shell'] } },
  ];
  const errors = validateRecipes({ recipesData, catalogData, repoRoot, projects });
  assert.ok(errors.some((e) => /projects\/bad/.test(e) && /缺配方 admin-crud 必选系统 host/.test(e)));
  assert.ok(!errors.some((e) => /projects\/good/.test(e)));
});
