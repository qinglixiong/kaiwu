// live-docs 生成器层内测试：纯函数渲染（接口参考 / 数据字典）与契约动作收集。
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectOperations, renderApiReference, renderDataDictionary, cell } from '../build.mjs';

const doc = {
  openapi: '3.1.0',
  paths: {
    '/api/demo/items.save': {
      post: {
        'x-kaiwu-action': 'items.save',
        'x-kaiwu-require': ['write', 'business'],
        summary: '保存商品',
        requestBody: { content: { 'application/json': { schema: {
          type: 'object', required: ['name'], properties: { name: { type: 'string' }, price: { type: 'number' } },
        } } } },
      },
    },
    '/api/demo/items.list': {
      get: { 'x-kaiwu-action': 'items.list', 'x-kaiwu-require': ['view', 'business'], summary: '列表' },
    },
  },
  components: { schemas: { Item: { type: 'object', required: ['id'], properties: { id: { type: 'string', description: '主键' } } } } },
};

test('collectOperations：按动作名排序并带出入参与权限', () => {
  const ops = collectOperations(doc);
  assert.deepEqual(ops.map((o) => o.action), ['items.list', 'items.save']);
  assert.deepEqual(ops[1].required, ['name']);
  assert.equal(ops[1].method, 'POST');
  assert.deepEqual(Object.keys(ops[0].properties), []);
});

test('renderApiReference：表格含动作、地址、权限、必填星号与生成头', () => {
  const md = renderApiReference('demo', '演示', collectOperations(doc), 'projects/demo/docs/contracts/*.openapi.json');
  assert.match(md, /自动生成：live-docs/);
  assert.match(md, /\| `items.save` \| POST `\/api\/demo\/items.save` \| write · business \| name\*\(string\)、price\(number\) \| 保存商品 \|/);
  assert.match(md, /共 2 个动作/);
});

test('renderDataDictionary：按必填标注字段并转义竖线', () => {
  const md = renderDataDictionary('demo', '演示', doc.components.schemas, 'src');
  assert.match(md, /## Item/);
  assert.match(md, /\| `id` \| string \| 是 \| 主键 \|/);
  assert.equal(cell('a|b'), 'a\\|b');
});