import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Input, renderToHtml as inputHtml } from '../assets/input/src/component.ts';
import { createInputBehavior } from '../assets/input/src/behavior.ts';
import { Select, renderToHtml as selectHtml } from '../assets/select/src/component.ts';
import { createSelectBehavior } from '../assets/select/src/behavior.ts';
import { Dialog, renderToHtml as dialogHtml } from '../assets/dialog/src/component.ts';
import { createDialogBehavior } from '../assets/dialog/src/behavior.ts';
import { Toast } from '../assets/toast/src/toast.ts';
import { createToastController } from '../assets/toast/src/controller.ts';
import { createToastManager } from '../assets/toast/src/state.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('storefront · 四类组件资产项目内独立使用', () => {
  it('Input：值/校验/键盘/无障碍/事件委托', () => {
    const b = createInputBehavior({ required: true, type: 'email', id: 'contact', label: '联系邮箱' });
    b.dispatch({ type: 'input', value: 'bad' });
    b.dispatch({ type: 'blur' });
    assert.equal(b.getState().error, '邮箱格式不正确');
    const html = inputHtml(Input(b.toProps()), { eventHandlers: 'omit' });
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /data-input-state="invalid"/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
  });

  it('Select：值/键盘/无障碍/事件委托', () => {
    const b = createSelectBehavior({ name: 'status', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙', disabled: true }, { value: 'c', label: '丙' }] });
    b.dispatch({ type: 'keydown', key: 'ArrowDown' });
    b.dispatch({ type: 'keydown', key: 'ArrowDown' });
    b.dispatch({ type: 'keydown', key: 'Enter' });
    assert.equal(b.getState().value, 'c');
    const html = selectHtml(Select(b.toProps()), { eventHandlers: 'omit' });
    assert.match(html, /role="combobox"/);
    assert.match(html, /data-select-value="c"/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
  });

  it('Dialog：打开关闭/生命周期/焦点/Esc/屏读语义', () => {
    const reasons: Array<string | null | undefined> = [];
    const b = createDialogBehavior({ id: 'confirm', title: '确认', focusReturnTo: '#btn' }, { onClose: (s) => reasons.push(s.reason) });
    b.dispatch({ type: 'open' });
    assert.equal(b.focusDirective().action, 'focus-first');
    b.dispatch({ type: 'keydown', key: 'Escape' });
    assert.equal(b.focusDirective().action, 'restore-focus');
    assert.deepEqual(reasons, ['escape']);
    const html = dialogHtml(Dialog({ id: 'confirm', title: '确认' }, '正文'), { eventHandlers: 'omit' });
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
  });

  it('Toast：语义/自动消失/多实例', () => {
    const node = Toast({ tone: 'danger', title: '失败' }, '写入失败');
    assert.equal(node.props.role, 'alert');
    assert.equal(node.props['aria-live'], 'assertive');
    const pending: Array<() => void> = [];
    const timers = { setTimeout: (fn: () => void) => { pending.push(fn); return 1; }, clearTimeout: () => { pending.length = 0; } };
    const ctrl = createToastController({ onClose: (e: { reason?: string }) => assert.equal(e.reason, 'timeout') });
    const manager = createToastManager({ autoDismissMs: 1000, ...timers, createController: () => ctrl });
    manager.push({ title: '定时关闭' });
    const fire = pending[0];
    assert.ok(fire);
    fire();
    assert.equal(ctrl.getState().open, false);
  });

  it('五类能力包凭证齐全且零平台运行时引用', () => {
    for (const cap of ['table', 'input', 'select', 'dialog', 'toast']) {
      const prov = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', cap, '.provenance.json'), 'utf8'));
      assert.equal(prov.asset, cap);
      assert.equal(prov.version, '0.1.1');
      assert.equal(prov.side, 'frontend');
      assert.equal(prov.admission.contractSurface, true);
      assert.equal(prov.admission.removable, true);
      const srcDir = path.join(ROOT, 'assets', cap, 'src');
      for (const name of fs.readdirSync(srcDir).filter((f) => f.endsWith('.ts'))) {
        const code = fs.readFileSync(path.join(srcDir, name), 'utf8');
        assert.doesNotMatch(code, /#platform|#a0\d|shell\.config|启动\.mjs/);
      }
    }
  });
});
