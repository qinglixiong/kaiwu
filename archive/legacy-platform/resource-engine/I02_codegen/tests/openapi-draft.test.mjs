import test from 'node:test';
import assert from 'node:assert/strict';
import {
  routeTableFromOpenApi,
  contractDraftFromOpenApi,
  OpenApiDraftError,
} from '../src/index.mjs';

function jsonBody(schema) {
  return { requestBody: { content: { 'application/json': { schema } } } };
}

const productsPageSchema = {
  properties: { name: { type: 'string' }, qty: { type: 'integer' } },
};
const productsUpdateSchema = {
  properties: {
    name: { type: 'string' },
    price: { type: 'number' },
    active: { type: 'boolean' },
    status: { type: 'string', enum: ['draft', 'on'] },
    meta: { type: 'object' },
    createdAt: { type: 'string', format: 'date-time' },
    cover: { type: 'string', format: 'binary' },
  },
};
const productsAddSchema = { properties: { name: { type: 'string' } } };

const doc = {
  openapi: '3.1.0',
  paths: {
    '/api/products/page': { post: { operationId: 'products_page', ...jsonBody(productsPageSchema) } },
    '/api/products/{id}': {
      get: { operationId: 'products_info' },
      put: { operationId: 'products_update', ...jsonBody(productsUpdateSchema) },
      delete: { operationId: 'products_remove' },
    },
    '/api/products/add': { post: { operationId: 'products_add', ...jsonBody(productsAddSchema) } },
    '/api/orders/export': { get: { operationId: 'orders_export' } },
  },
};

test('routeTableFromOpenApi：方法 → 动作、路径段 → 资源，未识别动作记 null', () => {
  const routes = routeTableFromOpenApi(doc, { basePath: '/api' });
  const byOp = Object.fromEntries(routes.map((r) => [r.operationId, r]));
  assert.equal(byOp.products_page.resource, 'products');
  assert.equal(byOp.products_page.verb, 'page');
  assert.equal(byOp.products_info.verb, 'info');
  assert.equal(byOp.products_add.verb, 'add');
  assert.equal(byOp.products_update.verb, 'update');
  assert.equal(byOp.products_remove.verb, 'remove');
  assert.equal(byOp.orders_export.resource, 'orders');
  assert.equal(byOp.orders_export.verb, 'export');
  assert.ok(routes.every((r) => r.method));
});

test('contractDraftFromOpenApi：按资源分组，字段来自写操作 schema，类型映射与枚举保留', () => {
  const drafts = contractDraftFromOpenApi(doc, { basePath: '/api' });
  assert.equal(drafts.length, 2);
  const products = drafts.find((d) => d.name === 'products');
  assert.ok(products);
  assert.deepEqual([...products.actions].sort(), ['add', 'info', 'page', 'remove', 'update']);
  const byName = Object.fromEntries(products.fields.map((f) => [f.name, f]));
  assert.equal(byName.name.type, 'string');
  assert.equal(byName.qty.type, 'integer');
  assert.equal(byName.price.type, 'number');
  assert.equal(byName.active.type, 'boolean');
  assert.deepEqual(byName.status.enum, ['draft', 'on']);
  assert.equal(byName.meta.type, 'json');
  assert.equal(byName.createdAt.type, 'datetime');
  assert.equal(byName.cover.type, 'file');
  assert.equal(products.timestamps, true);
});

test('contractDraftFromOpenApi：GET 只读资源不产出字段；同名字段不重复', () => {
  const drafts = contractDraftFromOpenApi(doc, { basePath: '/api' });
  const orders = drafts.find((d) => d.name === 'orders');
  assert.deepEqual(orders.fields, []);
  const products = drafts.find((d) => d.name === 'products');
  const names = products.fields.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
});

test('contractDraftFromOpenApi：schema 类型缺失时回退 string 并标注 inferred，不猜业务含义', () => {
  const loose = {
    paths: {
      '/api/loose/add': {
        post: { ...jsonBody({ properties: { note: {}, payload: { type: 'weird' } } }) },
      },
    },
  };
  const [draft] = contractDraftFromOpenApi(loose);
  const byName = Object.fromEntries(draft.fields.map((f) => [f.name, f]));
  assert.equal(byName.note.type, 'string');
  assert.equal(byName.note.inferred, true);
  assert.equal(byName.payload.type, 'string');
  assert.equal(byName.payload.inferred, true);
});

test('非法文档抛出 OpenApiDraftError，不静默产空草案', () => {
  assert.throws(() => routeTableFromOpenApi(null), OpenApiDraftError);
  assert.throws(() => contractDraftFromOpenApi({ paths: [] }), OpenApiDraftError);
});
