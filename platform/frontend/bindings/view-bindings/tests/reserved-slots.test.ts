import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/** 组件目录：每个组件都必须同时有 React 与 Vue 两个真实绑定位（结构并列，防无声删位或退回空壳）。 */
const componentsRoot = path.resolve(import.meta.dirname, '../../../components');
const ids = fs.readdirSync(componentsRoot).filter((name) => fs.existsSync(path.join(componentsRoot, name, 'manifest.json')));

test('每个组件都并列保留 React 与 Vue 绑定位，且两者都导出真实实现（D7b 起组件双绑定均已落地）', () => {
  assert.ok(ids.length >= 10, '组件目录数量异常：' + ids.length);
  for (const id of ids) {
    const bindings = path.join(componentsRoot, id, 'src', 'bindings');
    for (const [file, re] of [['react.ts', /export\s+(function|const)\s+createReact/], ['vue.ts', /export\s+(function|const)\s+createVue/]] as const) {
      const full = path.join(bindings, file);
      assert.ok(fs.existsSync(full), `${id} 缺 ${file} 绑定位：位置被删掉了`);
      assert.ok(re.test(fs.readFileSync(full, 'utf8')), `${id} 的 ${file} 不得是空壳，必须导出真实绑定工厂`);
    }
  }
});
