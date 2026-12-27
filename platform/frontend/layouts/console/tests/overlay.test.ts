import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_OVERLAY_STATE, openOverlay, pushOverlay, topOverlay, closeOverlay, clearOverlays, overlayWidthFor, OVERLAY_POLICIES,
} from '../src/overlay.ts';

describe('SHELL-06 Right Overlay Host 契约', () => {
  it('打开主面板不改变路由/标签身份，Esc 关闭后焦点归还触发控件', () => {
    const opened = openOverlay(EMPTY_OVERLAY_STATE, { kind: 'inspector', resourceId: 'proj-1', triggerId: 'btn-inspect' });
    assert.equal(opened.primary?.kind, 'inspector');
    assert.equal(opened.primary?.resourceId, 'proj-1');
    assert.equal(opened.primary?.modal, false);
    const res = closeOverlay(opened, 'escape');
    assert.equal(res.closed, true);
    assert.equal(res.blocked, false);
    assert.equal(res.focusTarget, 'btn-inspect');
    assert.equal(res.state.primary, null);
  });

  it('遮罩关闭按面板类型策略：assistant 不因遮罩关闭，inspector 可关闭', () => {
    const assistant = openOverlay(EMPTY_OVERLAY_STATE, { kind: 'assistant', resourceId: 'ai-1', triggerId: 'ai' });
    assert.equal(OVERLAY_POLICIES.assistant.closeOnBackdrop, false);
    const r1 = closeOverlay(assistant, 'backdrop');
    assert.equal(r1.closed, false);
    assert.equal(r1.blocked, false);
    assert.ok(r1.state.primary);
    const inspector = openOverlay(EMPTY_OVERLAY_STATE, { kind: 'inspector', resourceId: 'p-1' });
    assert.equal(closeOverlay(inspector, 'backdrop').closed, true);
  });

  it('脏内容在 Esc/遮罩关闭时先阻断，force 语义由调用方决定', () => {
    const dirty = openOverlay(EMPTY_OVERLAY_STATE, { kind: 'inspector', resourceId: 'p-1', dirty: true, triggerId: 't' });
    const blocked = closeOverlay(dirty, 'escape');
    assert.equal(blocked.closed, false);
    assert.equal(blocked.blocked, true);
    assert.equal(blocked.state.primary?.dirty, true);
    const viaButton = closeOverlay(dirty, 'button');
    assert.equal(viaButton.closed, true);
  });

  it('模态确认层以后进先出栈叠加，关闭逐层归还焦点', () => {
    let s = openOverlay(EMPTY_OVERLAY_STATE, { kind: 'task', resourceId: 'task-9', triggerId: 'task-btn' });
    s = pushOverlay(s, { kind: 'help', resourceId: 'confirm-close', triggerId: 'close-tab' });
    assert.equal(s.stack.length, 1);
    assert.equal(topOverlay(s)?.resourceId, 'confirm-close');
    assert.equal(topOverlay(s)?.modal, true);
    const first = closeOverlay(s, 'escape');
    assert.equal(first.closed, true);
    assert.equal(first.focusTarget, 'close-tab');
    assert.equal(topOverlay(first.state)?.resourceId, 'task-9');
    const second = closeOverlay(first.state, 'button');
    assert.equal(second.focusTarget, 'task-btn');
    assert.equal(second.state.primary, null);
  });

  it('打开新主面板清空旧模态栈；路由切换清空全部 Overlay', () => {
    let s = openOverlay(EMPTY_OVERLAY_STATE, { kind: 'task', resourceId: 'a' });
    s = pushOverlay(s, { kind: 'help', resourceId: 'confirm' });
    const next = openOverlay(s, { kind: 'detail', resourceId: 'b' });
    assert.equal(next.stack.length, 0);
    assert.equal(next.primary?.resourceId, 'b');
    const cleared = clearOverlays(next);
    assert.equal(cleared.primary, null);
  });

  it('Overlay 宽度按面板策略钳制，抽屉/全屏铺满', () => {
    const inspector = overlayWidthFor('inspector', 1440);
    assert.equal(inspector.width, 420);
    assert.equal(inspector.minWidth, 320);
    assert.equal(inspector.maxWidth, 420);
    const assistant = overlayWidthFor('assistant', 1280);
    assert.ok(assistant.width !== null && assistant.width >= 360 && assistant.width <= 480);
    const narrow = overlayWidthFor('inspector', 600, { drawer: true });
    assert.equal(narrow.width, null);
  });
});
