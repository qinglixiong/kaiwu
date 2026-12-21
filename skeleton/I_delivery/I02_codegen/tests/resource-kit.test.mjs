import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tableFromContract,
  menuSeedFromContract,
  openApiFromContract,
  resourceScaffold,
} from '../src/index.mjs';
import { defineResourceContract, actionsOf, permissionsOf } from '#b07';
import { defineTable, tableCreateSql } from '#e02';

const contract = defineResourceContract({
  name: 'products',
  title: '商品',
  fields: [
    { name: 'name', label: '名称', type: 'string', required: true, maxLength: 40, query: 'like', searchable: true },
    { name: 'sku', label: '编码', type: 'string', unique: true, query: 'eq' },
    { name: 'price', label: '售价', type: 'number', required: true, min: 0 },
    { name: 'qty', label: '库存', type: 'integer', min: 0 },
    { name: 'active', label: '上架', type: 'boolean', default: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], default: 'draft', query: 'eq' },
    { name: 'meta', label: '扩展', type: 'json' },
    { name: 'ownerId', label: '归属人', type: 'string', query: 'eq' },
    { name: 'deptId', label: '部门', type: 'string' },
  ],
  timestamps: true,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
});

test('tableFromContract：生成 E02 可校验表声明（REAL/TEXT/INTEGER/布尔/JSON/版本/时间戳）', () => {
  const def = tableFromContract(contract);
  const table = defineTable(def);
  assert.equal(table.collection, 'products');
  assert.equal(table.schema.table, 'products');
  assert.deepEqual(table.boolFields, ['active']);
  assert.deepEqual(table.jsonFields, ['meta']);
  const byField = Object.fromEntries(table.schema.columns.map((c) => [c.field, c]));
  assert.equal(byField.name.type, 'TEXT');
  assert.equal(byField.name.notNull, true);
  assert.equal(byField.price.type, 'REAL');
  assert.equal(byField.qty.type, 'INTEGER');
  assert.equal(byField.active.type, 'INTEGER');
  assert.equal(byField.meta.type, 'TEXT');
  assert.equal(byField.createdAt.type, 'INTEGER');
  assert.equal(byField.updatedAt.type, 'INTEGER');
  assert.equal(byField.version.type, 'INTEGER');
  assert.equal(byField.version.default, '1');
  const sql = tableCreateSql(table);
  assert.match(sql, /price REAL/);
  assert.match(sql, /version INTEGER NOT NULL DEFAULT 1/);
  assert.match(sql, /id TEXT PRIMARY KEY/);
  assert.equal(tableFromContract(defineResourceContract({ name: 'x', title: 'X', fields: [{ name: 'a' }] })).schema.table, 'x');
});

test('menuSeedFromContract：四权限点种子与父子关系', () => {
  const seed = menuSeedFromContract(contract);
  assert.deepEqual(seed.map((m) => m.code), ['products:list', 'products:add', 'products:update', 'products:remove']);
  assert.equal(seed[0].type, 'menu');
  assert.equal(seed[0].parent, null);
  assert.ok(seed.slice(1).every((m) => m.parent === seed[0].id && m.type === 'button'));
  assert.deepEqual(Object.values(permissionsOf(contract)), ['products:list', 'products:add', 'products:update', 'products:remove']);
});

test('openApiFromContract：六动作路径、实体/可写/错误 schema、可序列化', () => {
  const api = openApiFromContract(contract, { basePath: '/api', serverUrl: 'https://example.test' });
  assert.equal(api.openapi, '3.1.0');
  assert.equal(api.servers[0].url, 'https://example.test');
  assert.deepEqual(Object.keys(api.paths).map((p) => p.slice(1)).sort(), [...actionsOf(contract)].sort());
  assert.equal(api.paths['/api/products/page'].post.operationId, 'products_page');
  assert.equal(api.paths['/api/products/add'].post.requestBody.content['application/json'].schema.$ref, '#/components/schemas/Writable');
  assert.equal(api.components.schemas.Entity.properties.price.type, 'number');
  assert.deepEqual(api.components.schemas.Entity.properties.status.enum, ['draft', 'on']);
  assert.deepEqual(api.components.schemas.Entity.required.sort(), ['id', 'name', 'price'].sort());
  assert.ok(api.components.schemas.Writable.properties.sku);
  assert.deepEqual(JSON.parse(JSON.stringify(api)).info.title, '商品 CRUD API');
});

test('resourceScaffold：生成四件套文件清单且标明生成物不手改', () => {
  const files = resourceScaffold(contract, { baseDir: 'src/modules' });
  assert.deepEqual(files.map((f) => f.path), [
    'src/modules/products/resource.json',
    'src/modules/products/contract.mjs',
    'src/modules/products/table.mjs',
    'src/modules/products/README.md',
  ]);
  const json = JSON.parse(files[0].content);
  assert.equal(json.contract.name, 'products');
  assert.equal(json.table.schema.table, 'products');
  assert.equal(json.actions.add, 'api/products/add');
  assert.match(files[1].content, /defineResourceContract/);
  assert.match(files[2].content, /defineTable/);
  assert.match(files[2].content, /"type": "REAL"/);
  assert.match(files[3].content, /生成物（I02 resourceScaffold）：勿手改/);
  assert.match(files[3].content, /products:remove/);
});