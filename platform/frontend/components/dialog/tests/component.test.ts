import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Dialog } from '../src/component.ts';
import { toReactDialogNode } from '../index.ts';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactDialogNode(React, node) as React.ReactElement);
import { createDialogBehavior as createBehavior } from '../src/behavior.ts';

describe('dialog 能力资产 · 打开关闭/生命周期/焦点/Esc/屏读语义/多实例', () => {
  it('WAI-ARIA APG Dialog 语义与事件默认拒绝', () => {
    const html = renderToHtml(Dialog({ id: 'confirm', title: '确认删除', open: true, footer: '按钮' }, '确定要删除吗？'), { eventHandlers: 'omit' });
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.match(html, /aria-labelledby="confirm-title"/);
    assert.match(html, /data-state="open"/);
    assert.match(html, /<h2 class="dialog__title" id="confirm-title">确认删除<\/h2>/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
    assert.throws(() => Dialog({}), /可读标题/);
    assert.doesNotMatch(renderToHtml(Dialog({ title: 'x', onClose: () => {} })), /\bonclose=/i);
  });

  it('没传 id 时标题也要有 id，aria-labelledby 必须指得到', () => {
    const html = renderToHtml(Dialog({ title: '未命名实例', open: true }, '正文'), { eventHandlers: 'omit' });
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    assert.ok(labelledBy, '对话框必须有 aria-labelledby');
    assert.match(html, new RegExp(`<h2 class="dialog__title" id="${labelledBy}">未命名实例<\\/h2>`), '标签指向的标题必须存在');
    const onlyLabel = renderToHtml(Dialog({ 'aria-label': '仅有无障碍名', open: true }, '正文'), { eventHandlers: 'omit' });
    assert.match(onlyLabel, /aria-label="仅有无障碍名"/);
    assert.doesNotMatch(onlyLabel, /aria-labelledby=/);
  });

  it('打开/关闭与生命周期：Escape、遮罩、dismissible=false', () => {
    const life: Array<string | undefined> = [];
    const b = createBehavior({ title: 'x', onClose: (e) => life.push(e?.reason) }, { onOpen: () => life.push('opened'), onClose: () => life.push('closed') });
    assert.equal(b.getState().open, false);
    b.dispatch({ type: 'open' });
    assert.deepEqual(b.getState().openCount, 1);
    assert.equal(b.dispatch({ type: 'keydown', key: 'Escape' }), true);
    assert.equal(b.getState().reason, 'escape');
    assert.deepEqual(life, ['opened', 'escape', 'closed']);
    b.setProps({ dismissible: false });
    b.dispatch({ type: 'open' });
    b.dispatch({ type: 'keydown', key: 'Escape' });
    assert.equal(b.getState().open, true, 'dismissible=false 阻止 Esc 关闭');
    b.dispatch({ type: 'overlay.click' });
    assert.equal(b.getState().open, true, 'dismissible=false 阻止遮罩关闭');
    b.dispatch({ type: 'close', reason: 'api' });
    assert.equal(b.getState().open, false);
  });

  it('焦点进入/归还指令与多实例隔离', () => {
    const a = createBehavior({ id: 'dlg-a', open: true, focusReturnTo: '#btn-a' });
    const b = createBehavior({ id: 'dlg-b', open: false, focusReturnTo: '#btn-b' });
    assert.equal(a.focusDirective().action, 'focus-first');
    assert.equal(a.focusDirective().container, 'dlg-a');
    assert.equal(b.focusDirective().action, 'restore-focus');
    assert.equal(b.focusDirective().selector, '#btn-b');
    a.dispatch({ type: 'close' });
    assert.equal(a.focusDirective().action, 'restore-focus');
    assert.equal(b.getState().open, false, '实例状态互不干扰');
  });
});
