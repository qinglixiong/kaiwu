/**
 * 项目级单测：视图模型/渲染纯函数、契约声明一致性、后端持久化与接口处理。
 * 不启动 server.ts、不依赖平台；临时数据写在系统临时目录并清理。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';

const root = dirname(fileURLToPath(import.meta.url));
const projectRoot = dirname(root);
await build();

/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
const loadDist = <T>(specifier: string): Promise<T> => import(specifier) as Promise<T>;
const viewModel = await loadDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');
const renderer = await loadDist<typeof import('../frontend/render.ts')>('../frontend/dist/render.mjs');
const store = await loadDist<typeof import('../backend/store.ts')>('../backend/dist/store.mjs');
const http = await loadDist<typeof import('../backend/http.ts')>('../backend/dist/http.mjs');
const constants = JSON.parse(await readFile(join(projectRoot, 'contracts/constants.json'), 'utf8'));
const errorCodes = JSON.parse(await readFile(join(projectRoot, 'contracts/error-codes.json'), 'utf8'));
const schema = JSON.parse(await readFile(join(projectRoot, 'contracts/todo.schema.json'), 'utf8'));
const typesDecl = await readFile(join(projectRoot, 'contracts/types.d.ts'), 'utf8');

test('视图模型为纯函数：增删改状态不可变', () => {
  const initial = viewModel.createViewModel();
  assert.equal(initial.title, constants.PAGE_TITLE);
  assert.equal(initial.maxTitleLength, constants.MAX_TITLE_LENGTH);
  const todo = { id: 't1', title: '写样板', completed: false, createdAt: '2026-01-01T00:00:00.000Z' };
  const added = viewModel.addTodo(initial, todo);
  assert.equal(initial.todos.length, 0);
  assert.equal(added.todos.length, 1);
  const toggled = viewModel.toggleTodo(added, 't1');
  assert.equal(toggled.todos[0]?.completed, true);
  assert.equal(added.todos[0]?.completed, false);
  assert.equal(viewModel.removeTodo(toggled, 't1').todos.length, 0);
  assert.equal(viewModel.withError(initial, '出错').error, '出错');
});

test('标题校验遵循契约长度', () => {
  assert.equal(viewModel.validateTitle('   '), '标题不能为空');
  assert.equal(viewModel.validateTitle('合理标题'), null);
  assert.equal(viewModel.validateTitle('字'.repeat(constants.MAX_TITLE_LENGTH + 1)), `标题不能超过 ${constants.MAX_TITLE_LENGTH} 字`);
});

test('renderPage 纯函数且转义用户输入', () => {
  const todo = { id: 't1', title: '<script>alert(1)</script>', completed: false, createdAt: '2026-01-01T00:00:00.000Z' };
  const model = viewModel.createViewModel([todo]);
  const html = renderer.renderPage(model);
  assert.equal(html, renderer.renderPage(viewModel.createViewModel([todo])));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('共 1 条 · 已完成 0 条'));
});

test('contracts 仅含声明且彼此一致', () => {
  assert.equal(schema.properties.title.maxLength, constants.MAX_TITLE_LENGTH);
  assert.ok(schema.required.includes('title'));
  for (const code of Object.values(errorCodes)) {
    assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  }
  const decls = [...typesDecl.matchAll(/export\s+(?:interface|type)\s+(\w+)/g)].map((m) => m[1] ?? '');
  for (const name of ['Todo', 'TodoInput', 'TodoUpdateInput', 'TodoListResponse', 'TodoResponse', 'ApiErrorBody', 'HealthResponse', 'ErrorCode']) {
    assert.ok(decls.includes(name), `types.d.ts 缺少 ${name}`);
  }
});

test('后端 JSON 文件持久化：增查改删', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'standalone-store-'));
  const s = { dataFile: join(dir, 'todos.json') };
  try {
    assert.deepEqual(await store.listTodos(s), []);
    const created = await store.createTodo(s, { title: '第一条' });
    assert.equal(created.title, '第一条');
    assert.equal(created.completed, false);
    assert.equal((await store.listTodos(s)).length, 1);
    const updated = await store.updateTodo(s, created.id, { title: '改过', completed: true });
    assert.ok(updated);
    assert.equal(updated.title, '改过');
    assert.equal(updated.completed, true);
    assert.equal(await store.deleteTodo(s, created.id), true);
    assert.equal(await store.deleteTodo(s, created.id), false);
    assert.deepEqual(await store.listTodos(s), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('后端 handleApi：健康检查、校验错误码与 CRUD', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'standalone-api-'));
  const server = createServer((req, res) => {
    void http.handleApi(req, res, { store: { dataFile: join(dir, 'todos.json') }, serviceName: 'standalone-todos' });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('无法获取监听端口');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const health = await fetch(`${base}${constants.HEALTH_PATH}`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');

    const bad = await fetch(`${base}${constants.TODOS_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, errorCodes.VALIDATION_ERROR);

    const created = await fetch(`${base}${constants.TODOS_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '接口测试' }),
    });
    assert.equal(created.status, 201);
    const { todo } = await created.json();
    const patched = await fetch(`${base}${constants.TODOS_PATH}/${todo.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).todo.completed, true);
    const deleted = await fetch(`${base}${constants.TODOS_PATH}/${todo.id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 204);
    const missing = await fetch(`${base}${constants.TODOS_PATH}/${todo.id}`, { method: 'DELETE' });
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, errorCodes.NOT_FOUND);
    const wrongMethod = await fetch(`${base}${constants.TODOS_PATH}`, { method: 'PUT' });
    assert.equal(wrongMethod.status, 405);
    assert.equal((await wrongMethod.json()).error.code, errorCodes.METHOD_NOT_ALLOWED);
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    await rm(dir, { recursive: true, force: true });
  }
});
