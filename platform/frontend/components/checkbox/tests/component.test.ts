import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Checkbox, toReactCheckboxNode } from '../index.ts';
import { h } from '#kaiwu/view-runtime';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactCheckboxNode(React, node) as React.ReactElement);

describe('checkbox 能力资产 · 结构/语义/状态/富文本标签', () => {
  it('结构：原生 checkbox 承载状态，可见勾选框 aria-hidden，label 建立关联', () => {
    const html = renderToHtml(Checkbox({ id: 'agree', name: 'ids', value: 'scope', label: '同意范围', checked: true, required: true }), { eventHandlers: 'omit' });
    assert.match(html, /<div class="checkbox" data-size="md" data-state="default" data-invalid="false">/);
    assert.match(html, /<input class="checkbox__field" type="checkbox"[^>]* id="agree"[^>]* required[^>]* name="ids"[^>]* checked[^>]* value="scope"/);
    assert.match(html, /<label class="checkbox__control" for="agree">/);
    assert.match(html, /<span class="checkbox__box" aria-hidden="true"><\/span>/);
    assert.match(html, /<span class="checkbox__label">同意范围<\/span>/);
  });

  it('提示与校验错误：aria-describedby 关联、error 用 role=alert 播报', () => {
    const html = renderToHtml(Checkbox({ label: '同意', hint: '需要勾选', error: '必须同意' }), { eventHandlers: 'omit' });
    assert.match(html, /data-state="invalid"/);
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /aria-describedby="(checkbox-\d+)-hint (checkbox-\d+)-error"/);
    assert.match(html, /role="alert">必须同意<\/p>/);
  });

  it('禁用态与自动 id：多个勾选框不共用 id，禁用带 disabled', () => {
    const a = renderToHtml(Checkbox({ label: '甲', disabled: true }), { eventHandlers: 'omit' });
    const b = renderToHtml(Checkbox({ label: '乙' }), { eventHandlers: 'omit' });
    assert.match(a, /data-state="disabled"/);
    assert.match(a, / disabled/);
    const idA = /id="(checkbox-\d+)"/.exec(a)?.[1];
    const idB = /id="(checkbox-\d+)"/.exec(b)?.[1];
    assert.ok(idA && idB && idA !== idB, '自动 id 不得复用');
  });

  it('富文本标签：content 接受 VNode（徽标 + 文案）并正确转义文本', () => {
    const html = renderToHtml(Checkbox({ name: 'ids', value: 'e1' }, [h('span', { class: 'kw-badge' }, '建议'), ' 需求 <script>']), { eventHandlers: 'omit' });
    assert.match(html, /<span class="checkbox__label"><span class="kw-badge">建议<\/span> 需求 &lt;script&gt;<\/span>/);
    assert.doesNotMatch(html, /<script>/);
  });

  it('属性校验：未知属性、非法尺寸、非布尔开关与事件属性均被拒绝', () => {
    assert.throws(() => Checkbox({ unknown: true } as never), /未登记属性/);
    assert.throws(() => Checkbox({ size: 'xl' as never }), /不在标准取值内/);
    assert.throws(() => Checkbox({ disabled: 'yes' as never }), /必须是布尔值/);
    assert.doesNotMatch(renderToHtml(Checkbox({ onChange: () => {} })), /\bonchange=/i);
  });

  it('无可见标签时透传 aria-label；data/aria 透传随结构输出', () => {
    const html = renderToHtml(Checkbox({ 'aria-label': '全选', 'data-row': 'r1' }), { eventHandlers: 'omit' });
    assert.match(html, /aria-label="全选"/);
    assert.match(html, /data-row="r1"/);
    assert.doesNotMatch(html, /checkbox__label/);
  });
});
