/** 项目级单测：契约、权限分区、业务动作与原种子数据（不依赖平台宿主）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { AuditEntry } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as { LEDGER_DIRECTIONS: string[]; ROLE_PERMISSIONS: Record<string, unknown> };
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8')) as Record<string, string>;
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');

async function importDist<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

const { createService } = await importDist<typeof import('../backend/service.ts')>('../backend/dist/service.mjs');
const { seedDatabase } = await importDist<typeof import('../backend/seed.ts')>('../backend/dist/seed.mjs');
const vm = await importDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');
const render = await importDist<typeof import('../frontend/render.ts')>('../frontend/dist/render.mjs');

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  for (const name of ['ErrorCode', 'Project', 'LedgerEntry', 'Artifact', 'AuditEntry', 'ApiOk', 'ApiErrorBody']) {
    assert.ok(typesDecl.includes(name), `types.d.ts 缺少 ${name}`);
  }
  assert.deepEqual(constants.LEDGER_DIRECTIONS, ['收入', '支出']);
  assert.equal(Object.keys(constants.ROLE_PERMISSIONS).length, 3);
});

test('种子数据：真实设计资产与帮助正文完整内化', () => {
  const db = seedDatabase();
  const record = db['design-assets'][0];
  assert.ok(record);
  assert.equal(record.groups.length, 5);
  assert.equal(record.components.length, 27);
  assert.equal(record.recipes?.length, 18);
  assert.deepEqual(db.help.map((x) => x.scope), ['architecture', 'development', 'operations']);
  assert.ok((db.help[0]?.topics.length ?? 0) > 0);
  assert.equal(db.projects.length, 3);
  assert.equal(db.ledger.length, 5);
});

test('权限分区与业务动作：登录、增删改、类别引用保护、审计', () => {
  const service = createService(seedDatabase());
  assert.equal(service.login('admin', 'wrong'), null);
  const adminLogin = service.login('admin', 'admin123');
  assert.ok(adminLogin && adminLogin.user.role === 'admin');
  const admin = service.currentUser(adminLogin.token);
  assert.ok(admin);
  const viewerLogin = service.login('viewer', 'viewer123');
  assert.ok(viewerLogin);
  const viewer = service.currentUser(viewerLogin.token);
  assert.ok(viewer);
  assert.equal(service.can(admin, 'write', 'manage'), true);
  assert.equal(service.can(viewer, 'write', 'business'), false);
  assert.throws(() => service.actions['projects.save']({ name: '越权' }, viewer), /无权/);
  assert.throws(() => service.actions['projects.save']({ name: '' }, admin), /名称必填/);

  const saved = service.actions['projects.save']({ name: '测试项目', owner: '测试员', progress: 30 }, admin);
  assert.ok(saved.row.id);
  assert.equal(service.get('projects', saved.row.id)?.name, '测试项目');
  assert.equal(service.actions['projects.archive']({ id: saved.row.id }, admin).message.includes('已归档'), true);
  assert.equal(service.actions['projects.restore']({ id: saved.row.id }, admin).message.includes('解除归档'), true);
  assert.equal(service.actions['projects.remove']({ id: saved.row.id }, admin).message.includes('已删除'), true);

  assert.throws(() => service.actions['categories.remove']({ id: 'c-rnd' }, admin), /仍被流水引用/);
  const ledger = service.actions['ledger.save']({ title: '测试流水', amount: 12.5, projectId: 'p-cockpit', categoryId: 'c-rnd', direction: '支出' }, admin);
  assert.equal(ledger.row.amount, 12.5);
  assert.equal(service.actions['ledger.remove']({ id: ledger.row.id }, admin).message.includes('已删除'), true);

  assert.equal(service.actions['settings.save']({ siteName: '开物 · 测试' }, admin).message.includes('已保存'), true);
  assert.equal(service.actions['audit.list']({}, admin).rows.some((a: AuditEntry) => a.action === 'auth.login.failed'), true);
  service.logout(adminLogin.token);
  assert.equal(service.currentUser(adminLogin.token), null);
});

test('前端纯函数：设计资产检索、收支汇总与 HTML 转义', () => {
  const record = seedDatabase()['design-assets'][0];
  assert.ok(vm.filterComponents(record, '').length >= 27);
  assert.equal(vm.ledgerSummary([{ direction: '收入', amount: 10 }, { direction: '支出', amount: 4 }]).expense, 4);
  assert.deepEqual(vm.visibleTabs(['business:view']).map((t) => t.id).includes('accounts'), false);
  const model = vm.createViewModel({
    user: { username: 'admin', name: '<script>x</script>', role: 'admin' },
    perms: ['*'], tabs: vm.visibleTabs(['*']), activeTab: 'projects',
    data: { projects: [{ id: 'p1', name: '<img onerror=1>', code: 'P1', owner: 'A', status: '进行中', progress: 10, summary: '', repo: '' }] },
    banner: null, error: null,
  });
  const html = render.renderPage(model, true);
  assert.ok(!html.includes('<script>x</script>'));
  assert.ok(!html.includes('<img onerror=1>'));
  assert.ok(html.includes('&lt;img onerror=1&gt;'));
  assert.equal(html, render.renderPage(model, true));
});
