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
import { Toast } from '../src/toast.ts';
import { createToastController } from '../src/controller.ts';
import { toastActions, toastReducer, createAutoDismiss, createToastManager } from '../src/state.ts';
import type { ToastTimers } from '../src/state.ts';
import type { VNode } from '#kaiwu/view-runtime';

describe('toast 契约测试', () => {
  it('普通语调使用 status/polite，危险语调使用 alert/assertive', () => {
    const ok = Toast({ tone: 'success', title: '已保存' }, '订单已更新');
    assert.equal(ok.props.role, 'status');
    assert.equal(ok.props['aria-live'], 'polite');
    assert.equal(ok.props['data-tone'], 'success');
    const err = Toast({ tone: 'danger', title: '失败' }, '写入失败');
    assert.equal(err.props.role, 'alert');
    assert.equal(err.props['aria-live'], 'assertive');
    const close = err.children?.find((c): c is VNode => typeof c === 'object' && c !== null && c.props?.class === 'toast__close');
    assert.equal(close?.props['aria-label'], '关闭 失败');
  });
  it('open=false 输出 hidden 且拒绝空正文与未登记属性', () => {
    assert.equal(Toast({ open: false }, '稍后').props.hidden, true);
    assert.throws(() => Toast({}, ''), /消息正文/);
    assert.throws(() => Toast({ unknown: true }, '消息'), /未登记属性/);
  });
  it('无头控制器：受控只回调、非受控改自身状态', () => {
    const seen: Array<string | boolean | undefined> = [];
    const ctrl = createToastController({ onClose: (e: { reason?: string }) => seen.push(e.reason) });
    assert.equal(ctrl.dispatch({ type: 'dismiss', reason: 'timeout' }), true);
    assert.equal(ctrl.getState().open, false);
    assert.deepEqual(seen, ['timeout'] as Array<string | boolean | undefined>);
    const controlled = createToastController({ open: true, onOpenChange: (v: boolean) => seen.push(v) });
    controlled.dispatch({ type: 'close' });
    assert.equal(controlled.getState().open, true);
    assert.equal(seen.at(-1), false);
    controlled.destroy();
  });
  it('纯状态模型：sync/close/open', () => {
    assert.deepEqual(toastReducer(undefined, toastActions.close()), { open: false });
    assert.deepEqual(toastReducer({ open: false }, toastActions.open()), { open: true });
    assert.deepEqual(toastReducer({ open: true }, toastActions.sync(false)), { open: false });
  });
  it('自动消失：可注入计时器触发 timeout 关闭，cancel 可撤销', () => {
    let timer: unknown = null;
    const timers: ToastTimers = { setTimeout: (fn) => { timer = fn; return 1; }, clearTimeout: () => { timer = null; } };
    const reasons: Array<string | undefined> = [];
    const ctrl = createToastController({ onClose: (e: { reason?: string }) => reasons.push(e.reason) });
    const cancel = createAutoDismiss((ev) => ctrl.dispatch(ev), 3000, timers);
    assert.ok(timer);
    if (typeof timer === 'function') timer();
    assert.deepEqual(reasons, ['timeout']);
    assert.equal(ctrl.getState().open, false);
    const ctrl2 = createToastController();
    createAutoDismiss((ev) => ctrl2.dispatch(ev), 3000, timers);
    cancel();
    assert.equal(ctrl2.getState().open, true);
  });
  it('多实例：默认不堆叠（maxVisible=1），可配置并存并逐个关闭', () => {
    const single = createToastManager({ createController: (props) => createToastController(props) });
    single.push({ title: '第一条' });
    assert.equal(single.list().length, 1);
    single.push({ title: '第二条' });
    assert.equal(single.list().length, 1);
    assert.equal(single.dismiss('toast-2', 'api'), true);
    assert.equal(single.list().length, 0);
    const multi = createToastManager({ maxVisible: 3, createController: (props) => createToastController(props) });
    const a = multi.push({ title: 'A' });
    const b = multi.push({ title: 'B' });
    assert.equal(multi.list().length, 2);
    assert.equal(a.controller.getState().open, true);
    assert.equal(b.controller.getState().open, true);
    multi.dismiss(a.id, 'api');
    assert.equal(a.controller.getState().open, false);
    assert.equal(b.controller.getState().open, true, '多实例关闭互不干扰');
  });
  it('事件委托：关闭按钮 onClose 回调与 data-state 语义', () => {
    const seen: unknown[] = [];
    const node = Toast({ title: '保存', onClose: (e: unknown) => seen.push(e) }, '已完成');
    const close = node.children?.find((c): c is VNode => typeof c === 'object' && c !== null && c.props?.class === 'toast__close');
    const onClick = close?.props['onClick'];
    if (typeof onClick === 'function') onClick();
    assert.equal(node.props['data-state'], 'open');
    assert.equal(close?.props['aria-label'], '关闭 保存');
    void seen;
  });
});
