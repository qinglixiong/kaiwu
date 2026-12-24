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
import { toastActions, toastReducer } from '../src/state.ts';

describe('toast 契约测试', () => {
  it('普通语调使用 status/polite，危险语调使用 alert/assertive', () => {
    const ok = Toast({ tone: 'success', title: '已保存' }, '订单已更新');
    assert.equal(ok.props.role, 'status');
    assert.equal(ok.props['aria-live'], 'polite');
    assert.equal(ok.props['data-tone'], 'success');
    const err = Toast({ tone: 'danger', title: '失败' }, '写入失败');
    assert.equal(err.props.role, 'alert');
    assert.equal(err.props['aria-live'], 'assertive');
    const close = err.children.find((c) => c && c.props?.class === 'toast__close');
    assert.equal(close.props['aria-label'], '关闭 失败');
  });
  it('open=false 输出 hidden 且拒绝空正文与未登记属性', () => {
    assert.equal(Toast({ open: false }, '稍后').props.hidden, true);
    assert.throws(() => Toast({}, ''), /消息正文/);
    assert.throws(() => Toast({ unknown: true }, '消息'), /未登记属性/);
  });
  it('无头控制器：受控只回调、非受控改自身状态', () => {
    const seen = [];
    const ctrl = createToastController({ onClose: (e) => seen.push(e.reason) });
    assert.equal(ctrl.dispatch({ type: 'dismiss', reason: 'timeout' }), true);
    assert.equal(ctrl.getState().open, false);
    assert.deepEqual(seen, ['timeout']);
    const controlled = createToastController({ open: true, onOpenChange: (v) => seen.push(v) });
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
});
