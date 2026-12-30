import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Switch, toReactSwitchNode } from '../index.ts';
import { h } from '#kaiwu/view-runtime';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactSwitchNode(React, node) as React.ReactElement);

describe('switch 能力资产 · 结构/语义/状态/状态文案', () => {
  it('结构：原生 checkbox 加 role=switch，轨道与滑块 aria-hidden，label 建立关联', () => {
    const html = renderToHtml(Switch({ id: 'auto', name: 'autoPublish', value: '1', label: '自动发布', checked: true }), { eventHandlers: 'omit' });
    assert.match(html, /<div class="switch" data-size="md" data-state="default" data-invalid="false">/);
    assert.match(html, /<input class="switch__field" type="checkbox" role="switch"[^>]* id="auto"[^>]* name="autoPublish"[^>]* checked[^>]* value="1"/);
    assert.match(html, /<label class="switch__control" for="auto">/);
    assert.match(html, /<span class="switch__track" aria-hidden="true"><span class="switch__thumb"><\/span><\/span>/);
    assert.match(html, /<span class="switch__label">自动发布/);
  });

  it('状态文案：checkedLabel/uncheckedLabel 同时输出，由皮肤按 :checked 切换显隐', () => {
    const html = renderToHtml(Switch({ label: '自动发布', checkedLabel: '已开启', uncheckedLabel: '已关闭' }), { eventHandlers: 'omit' });
    assert.match(html, /<span class="switch__state"><span data-switch-when="unchecked">已关闭<\/span><span data-switch-when="checked">已开启<\/span><\/span>/);
  });

  it('提示与校验错误：aria-describedby 关联、error 用 role=alert 播报', () => {
    const html = renderToHtml(Switch({ label: '发布', hint: '仅影响预览', error: '需要先批准规划' }), { eventHandlers: 'omit' });
    assert.match(html, /data-state="invalid"/);
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /aria-describedby="(switch-\d+)-hint (switch-\d+)-error"/);
    assert.match(html, /role="alert">需要先批准规划<\/p>/);
  });

  it('禁用态、尺寸与自动 id：不共用 id，尺寸走枚举', () => {
    const a = renderToHtml(Switch({ label: '甲', disabled: true, size: 'sm' }), { eventHandlers: 'omit' });
    const b = renderToHtml(Switch({ label: '乙', size: 'lg' }), { eventHandlers: 'omit' });
    assert.match(a, /data-size="sm" data-state="disabled"/);
    assert.match(b, /data-size="lg"/);
    const idA = /id="(switch-\d+)"/.exec(a)?.[1];
    const idB = /id="(switch-\d+)"/.exec(b)?.[1];
    assert.ok(idA && idB && idA !== idB, '自动 id 不得复用');
  });

  it('富文本标签与转义：content 接受 VNode', () => {
    const html = renderToHtml(Switch({}, [h('strong', {}, '预览'), ' <b>危险</b>']), { eventHandlers: 'omit' });
    assert.match(html, /<span class="switch__label"><strong>预览<\/strong> &lt;b&gt;危险&lt;\/b&gt;<\/span>/);
  });

  it('属性校验：未知属性、非法尺寸、非布尔开关与事件属性均被拒绝', () => {
    assert.throws(() => Switch({ unknown: true } as never), /未登记属性/);
    assert.throws(() => Switch({ size: 'xl' as never }), /不在标准取值内/);
    assert.throws(() => Switch({ disabled: 'yes' as never }), /必须是布尔值/);
    assert.doesNotMatch(renderToHtml(Switch({ onChange: () => {} })), /\bonchange=/i);
  });
});
