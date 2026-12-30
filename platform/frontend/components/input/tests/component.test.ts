import { describe, it } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Input } from '../src/component.ts';
import { toReactInputNode } from '../index.ts';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactInputNode(React, node) as React.ReactElement);
import { createInputBehavior as createBehavior } from '../src/behavior.ts';

describe('input 能力资产 · 结构/值/校验/键盘/无障碍/事件委托', () => {
  it('结构与无障碍：label/hint/error/aria-describedby/aria-invalid 且事件默认拒绝', () => {
    const node = Input({ id: 'email', label: '邮箱', type: 'email', value: 'a@b.com', hint: '工作邮箱', error: '格式错误', 'data-field': 'email' });
    const html = renderToHtml(node, { eventHandlers: 'omit' });
    assert.match(html, /<div class="input"[^>]*data-state="invalid"/);
    assert.match(html, /<label class="input__label" for="email">邮箱<\/label>/);
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /aria-describedby="email-hint email-error"/);
    assert.match(html, /role="alert"/);
    assert.match(html, /data-field="email"/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
    assert.doesNotMatch(renderToHtml(Input({ onChange: () => {} })), /\bonchange=/i);
  });

  it('有标签就必须有 label→field 关联：没传 id 时自动生成并双向一致', () => {
    const html = renderToHtml(Input({ label: '项目名称' }), { eventHandlers: 'omit' });
    const labelFor = /<label class="input__label" for="([^"]+)">项目名称<\/label>/.exec(html)?.[1];
    const fieldId = /<input class="input__field"[^>]* id="([^"]+)"/.exec(html)?.[1];
    assert.ok(labelFor, '标签必须带 for');
    assert.equal(fieldId, labelFor, '输入框 id 必须与标签 for 一致');
    const second = /<label class="input__label" for="([^"]+)"/.exec(renderToHtml(Input({ label: '另一个' }), { eventHandlers: 'omit' }))?.[1];
    assert.notEqual(second, labelFor, '同一页面多个输入框不得共用自动 id');
  });

  it('值与状态：受控/非受控输入、必填与格式校验、blur 触发错误', () => {
    const seen: Array<string | null> = [];
    const behavior = createBehavior({ required: true, type: 'email', onChange: (e) => seen.push(e.value), onBlur: (e) => seen.push(e.error) });
    assert.equal(behavior.dispatch({ type: 'input', value: 'bad' }), true);
    assert.equal(behavior.getState().value, 'bad');
    assert.equal(behavior.getState().error, null, '未 blur 前不打断输入');
    assert.equal(behavior.dispatch({ type: 'blur' }), true);
    assert.equal(behavior.getState().error, '邮箱格式不正确');
    assert.equal(behavior.toProps()['data-input-state'], 'invalid');
    behavior.dispatch({ type: 'input', value: 'ok@example.com' });
    assert.equal(behavior.getState().error, null);
    assert.deepEqual(seen, ['bad', '邮箱格式不正确', 'ok@example.com']);
    behavior.dispatch({ type: 'input.clear' });
    assert.equal(behavior.getState().error, '必填项');
  });

  it('键盘与事件委托：Enter 提交、Escape 清空，data-* 钩子随结构输出', () => {
    let committed = null;
    const behavior = createBehavior({ required: true, onCommit: (e) => { committed = e.value; } });
    behavior.dispatch({ type: 'input', value: 'hello' });
    behavior.dispatch({ type: 'keydown', key: 'Enter' });
    assert.equal(committed, 'hello');
    behavior.dispatch({ type: 'keydown', key: 'Escape' });
    assert.equal(behavior.getState().value, '');
    const html = renderToHtml(Input(behavior.toProps()), { eventHandlers: 'omit' });
    assert.match(html, /data-input-value=""/);
    assert.match(html, /data-input-state="invalid"/);
  });

  it('可移植：只允许相对导入与平台公共视图运行时入口', () => {
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
    for (const name of ['component.ts', 'behavior.ts']) {
      const specs = [...fs.readFileSync(path.join(dir, name), 'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
      for (const spec of specs) assert.match(spec, /^(?:\.\/|#kaiwu\/view-runtime$)/, `${name} 非相对/公共运行时导入：${spec}`);
    }
    void createBehavior;
  });
});
