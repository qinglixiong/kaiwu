import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createVuePreviewFactories, RESERVED_REASON as VUE_REASON } from '../vue/index.ts';

const root = path.resolve(import.meta.dirname, '..');

test('资产样例按框架并列：model 中立、react 视图、vue 保留位都在', () => {
  for (const dir of ['model', 'react', 'vue']) {
    assert.ok(fs.existsSync(path.join(root, dir)), `showcase 缺 ${dir} 位`);
  }
  const modelFiles = fs.readdirSync(path.join(root, 'model')).filter((name) => name.endsWith('.ts'));
  for (const name of modelFiles) {
    const source = fs.readFileSync(path.join(root, 'model', name), 'utf8');
    assert.equal(/from ['"][^'"]*react/.test(source), false, `model/${name} 不得依赖渲染框架`);
  }
});

test('Vue 预览渲染适配器是保留位：调用即抛错', () => {
  assert.throws(() => createVuePreviewFactories(), new RegExp(VUE_REASON.slice(0, 16)));
});
