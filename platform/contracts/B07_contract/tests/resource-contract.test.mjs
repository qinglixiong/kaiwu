import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defineResourceContract,
  permissionsOf,
  actionsOf,
  actionOf,
  writableFieldsOf,
  publicFieldsOf,
  createCrudProtocol,
  describeCrudActions,
} from '../src/index.mjs';

const sample = () => defineResourceContract({
  name: 'products',
  title: '商品',
  fields: [
    { name: 'name', label: '名称', type: 'string', required: true, maxLength: 40, query: 'like', searchable: true },
    { name: 'sku', type: 'string', unique: true },
    { name: 'price', type: 'number', min: 0 },
    { name: 'status', type: 'enum', enum: ['draft', 'on'], default: 'draft', query: true },
    { name: 'ownerId', type: 'string', query: 'eq' },
    { name: 'deptId', type: 'string' },
    { name: 'note', type: 'text', readonly: true },
  ],
  guards: ['priceRule'],
  timestamps: true,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
});

test('资源契约：归一化、默认值、权限点、动作与只读字段', () => {
  const c = sample();
  assert.equal(c.schema, 'resource-contract/1');
  assert.equal(c.collection, 'products');
  assert.deepEqual(permissionsOf(c), { list: 'products:list', add: 'products:add', update: 'products:update', remove: 'products:remove' });
  assert.deepEqual(actionsOf(c), ['api/products/list', 'api/products/page', 'api/products/info', 'api/products/add', 'api/products/update', 'api/products/remove']);
  assert.equal(actionOf(c, 'page'), 'api/products/page');
  assert.equal(c.fields.find((f) => f.name === 'name').query, 'like');
  assert.equal(c.fields.find((f) => f.name === 'status').query, 'eq');
  assert.equal(c.fields.find((f) => f.name === 'note').list, false);
  assert.deepEqual(c.timestamps, { createdAt: 'createdAt', updatedAt: 'updatedAt' });
  assert.deepEqual(c.dataScope, { ownerField: 'ownerId', deptField: 'deptId' });
  assert.deepEqual(writableFieldsOf(c).map((f) => f.name), ['name', 'sku', 'price', 'status', 'ownerId', 'deptId']);
  assert.ok(publicFieldsOf(c).every((f) => f.name !== 'note'));
  assert.equal(Object.isFrozen(c), true);
  assert.equal(Object.isFrozen(c.fields[0]), true);
});

test('资源契约：非法声明一律报错不静默回退', () => {
  assert.throws(() => defineResourceContract({ name: 'Bad Name', title: 'x', fields: [{ name: 'a' }] }), /name/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [] }), /至少一个字段/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'id' }] }), /保留字段/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a' }, { name: 'a' }] }), /字段重复/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a', type: 'enum' }] }), /enum/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a', type: 'nope' }] }), /不支持的字段类型/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a', query: 'like', type: 'number' }] }), /like/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a' }], timestamps: { createdAt: 'a', updatedAt: 'b' } }), /冲突/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a' }], pageSize: 50, maxPageSize: 10 }), /maxPageSize/);
  assert.throws(() => defineResourceContract({ name: 'x', title: 'x', fields: [{ name: 'a' }], guards: [''] }), /guards/);
});

test('动作协议：成功路由、请求体解析、401、未知动作、错误状态映射', async () => {
  const contract = sample();
  const calls = [];
  const module = {
    async dispatch(ctx, verb, payload) {
      calls.push([verb, payload, ctx.user.id]);
      if (verb === 'info') {
        if (payload.id === 'missing') {
          const e = new Error('商品不存在'); e.status = 404; e.code = 'NOT_FOUND'; throw e;
        }
        return { id: payload.id, name: '铜线' };
      }
      if (verb === 'add') {
        const e = new Error('字段校验失败'); e.status = 400; e.code = 'VALIDATION_FAILED'; e.fields = { name: '名称必填' }; throw e;
      }
      if (verb === 'update') {
        const e = new Error('已冲突'); e.status = 409; e.code = 'ConflictError'; throw e;
      }
      if (verb === 'remove') {
        const e = new Error('内部炸了'); throw e;
      }
      return { ok: true, verb };
    },
  };
  const protocols = createCrudProtocol({
    contract,
    module,
    resolveActor: (req) => (req.headers?.['x-user'] ? { id: req.headers['x-user'] } : null),
  });
  assert.deepEqual(protocols.actions, actionsOf(contract));
  assert.equal(describeCrudActions(contract).page, 'api/products/page');

  let r = await protocols.handle({ action: '/api/products/page', headers: { 'x-user': 'u1' }, body: '{"page":2}' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, verb: 'page' });
  assert.deepEqual(calls.at(-1), ['page', { page: 2 }, 'u1']);

  r = await protocols.handle({ action: 'api/products/info', headers: { 'x-user': 'u1' }, body: { id: 'p1' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.name, '铜线');

  r = await protocols.handle({ action: 'api/products/info', headers: { 'x-user': 'u1' }, body: '{"id":"missing"}' });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: '商品不存在', code: 'NOT_FOUND' });

  r = await protocols.handle({ action: 'api/products/add', headers: { 'x-user': 'u1' }, body: '{"name":""}' });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'VALIDATION_FAILED');
  assert.deepEqual(r.body.fields, { name: '名称必填' });

  r = await protocols.handle({ action: 'api/products/update', headers: { 'x-user': 'u1' }, body: {} });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'ConflictError');

  r = await protocols.handle({ action: 'api/products/remove', headers: { 'x-user': 'u1' }, body: {} });
  assert.equal(r.status, 500);
  assert.deepEqual(r.body, { error: '服务器内部错误', code: 'INTERNAL_ERROR' });

  r = await protocols.handle({ action: 'api/products/page', headers: {}, body: {} });
  assert.equal(r.status, 401);
  assert.equal(r.body.code, 'UNAUTHORIZED');

  r = await protocols.handle({ action: 'api/other/page', headers: { 'x-user': 'u1' }, body: {} });
  assert.equal(r.status, 404);
  assert.equal(r.body.code, 'ACTION_UNKNOWN');

  r = await protocols.handle({ action: 'api/products/page', headers: { 'x-user': 'u1' }, body: '{bad' });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'BODY_INVALID_JSON');

  r = await protocols.handle({ action: 'api/products/page', headers: { 'x-user': 'u1' }, body: '[]' });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'BODY_NOT_OBJECT');
});

test('动作协议：解析操作者异常按未登录处理；配置缺失直接报错', async () => {
  const contract = sample();
  const module = { dispatch: async () => ({}) };
  const p = createCrudProtocol({ contract, module, resolveActor: () => { throw new Error('boom'); } });
  const r = await p.handle({ action: 'api/products/page', body: {} });
  assert.equal(r.status, 401);
  assert.throws(() => createCrudProtocol({ contract, module }), /resolveActor/);
  assert.throws(() => createCrudProtocol({ contract, module: {}, resolveActor: () => null }), /module/);
});
