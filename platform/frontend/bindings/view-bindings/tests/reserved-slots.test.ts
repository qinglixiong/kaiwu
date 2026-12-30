import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/** 组件目录：每个组件都必须有 React 与 Vue 两个绑定位，Vue 位是保留位。 */
const componentsRoot = path.resolve(import.meta.dirname, '../../../components');
const ids = fs.readdirSync(componentsRoot).filter((name) => fs.existsSync(path.join(componentsRoot, name, 'manifest.json')));

test('每个组件都有 React 与 Vue 两个绑定位（Vue 为保留位，不导出 API）', () => {
  assert.ok(ids.length >= 10, '组件目录数量异常：' + ids.length);
  for (const id of ids) {
    const bindings = path.join(componentsRoot, id, 'src', 'bindings');
    assert.ok(fs.existsSync(path.join(bindings, 'react.ts')), `${id} 缺 React 绑定位`);
    const vue = path.join(bindings, 'vue.ts');
    assert.ok(fs.existsSync(vue), `${id} 缺 Vue 绑定位：位置被删掉了`);
    if (id !== 'select') {
      const source = fs.readFileSync(vue, 'utf8');
      assert.equal(/export\s+(function|const|class)/.test(source), false, `${id} 的 Vue 保留位不得声明 API，避免承诺未实现的实现`);
    }
  }
});
