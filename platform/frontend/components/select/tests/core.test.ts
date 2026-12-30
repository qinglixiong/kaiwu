import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSelectModel,
  initialSelectState,
  normalizeOptions,
  transition,
} from '../src/core.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Select } from '../src/component.ts';
import { toReactSelectNode } from '../index.ts';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactSelectNode(React, node) as React.ReactElement);
import { createSelectBehavior } from '../src/behavior.ts';
import { createSelectController } from '../src/bindings/controller.ts';
import {
  runSelectCoreConformance,
  SELECT_VECTORS,
  SELECT_CONFORMANCE_SCHEMA,
} from '../conformance/vectors.ts';
import type { SelectEffect, SelectOption } from '../src/core.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OPTIONS: readonly SelectOption[] = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' },
];

describe('select 可移植核心（S05）conformance', () => {
  it('共享状态/行为向量在核心上全部通过', () => {
    const report = runSelectCoreConformance();
    assert.equal(report.schema, SELECT_CONFORMANCE_SCHEMA);
    assert.equal(report.failed, 0, JSON.stringify(report.checks.filter((check) => !check.ok), null, 2));
    assert.equal(report.ok, true);
    assert.ok(report.total >= 40, `向量断言数量不足：${report.total}`);
    const ids = SELECT_VECTORS.map((vector) => vector.id);
    for (const required of ['initial-empty', 'initial-valid', 'initial-invalid', 'empty-options', 'disabled-component', 'single-option', 'all-disabled', 'wrap-next-prev', 'skip-disabled', 'enter-select', 'space-select', 'escape-close', 'controlled-set-value', 'effect-order-same-value', 'repeated-actions']) {
      assert.ok(ids.includes(required), `缺少向量 ${required}`);
    }
  });

  it('核心源文件只依赖平台触发契约的公开入口，不 import 任何框架/宿主/运行时', () => {
    const source = fs.readFileSync(path.join(HERE, '../src/core.ts'), 'utf8');
    const specs = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1] ?? '');
    for (const spec of specs) {
      assert.equal(spec.startsWith('.'), true, `core.ts 只能使用相对导入（发现 ${spec}）`);
      assert.match(spec, /primitives\/trigger-contract\/index\.ts$/, `core.ts 只允许消费平台统一触发契约的公开入口（发现 ${spec}）`);
    }
    assert.equal(/\b(document|window|globalThis|localStorage|sessionStorage)\b/.test(source), false, 'core.ts 不得访问 DOM/全局');
    assert.equal(/\b(react|react-dom|vue)\b/i.test(source), false, 'core.ts 不得包含框架引用');
    assert.equal(/\bprocess\.|node:/i.test(source), false, 'core.ts 不得依赖 Node API');
  });

  it('边界输入校验失败关闭：非法 options/value/action 抛出明确错误', () => {
    assert.throws(() => normalizeOptions('bad'), /必须是数组/);
    assert.throws(() => normalizeOptions([{ value: {}, label: 'x' }]), /\{ value, label/);
    assert.throws(() => normalizeOptions([{ value: 'x', label: 'x', disabled: 'yes' }]), /disabled 必须是布尔值/);
    const model = createSelectModel({ options: OPTIONS });
    const initial = initialSelectState(model, 'a');
    assert.throws(() => transition(initial, model, { type: 'replace-options', options: [{ value: 'x' } as never] }), /\{ value, label/);
    assert.throws(() => transition(initial, model, { type: 'set-value', value: Number.NaN }), /set-value/);
    assert.throws(() => transition(initial, model, null as never), /action/);
  });

  it('transition 是纯函数：重复执行同一输入输出一致且不修改入参', () => {
    const model = createSelectModel({ options: OPTIONS });
    const initial = initialSelectState(model, 'b');
    const snapshot = JSON.stringify(initial);
    const first = transition(initial, model, { type: 'open' });
    const second = transition(initial, model, { type: 'open' });
    assert.deepEqual(first, second);
    assert.equal(JSON.stringify(initial), snapshot, '不得修改入参 state');
    const next = transition(first.state, model, { type: 'select', index: 2 });
    assert.deepEqual(next.effects, [
      { type: 'value-changed', value: 'c' },
      { type: 'open-changed', open: false },
    ]);
  });
});

describe('select 绑定控制器（S06 宿主无关层）与核心共用同一份向量', () => {
  it('controller 在每个向量步骤上与核心 state/effects/handled 完全一致', () => {
    for (const vector of SELECT_VECTORS) {
      const effects: SelectEffect[] = [];
      const controller = createSelectController({
        options: vector.model.options,
        ...(vector.model.disabled ? { disabled: true } : {}),
        ...(vector.initialValue !== undefined ? { value: vector.initialValue } : {}),
        onChange: (value) => { effects.push({ type: 'value-changed', value }); },
        onOpenChange: (open) => { effects.push({ type: 'open-changed', open }); },
      });
      if (vector.expectedInitial) {
        assert.deepEqual(controller.getState(), vector.expectedInitial, `${vector.id}:initial`);
      }
      vector.steps.forEach((entry, index) => {
        effects.length = 0;
        const handled = controller.dispatch(entry.action);
        assert.deepEqual(
          { state: controller.getState(), effects, handled },
          entry.expected,
          `${vector.id}:step-${index + 1}`,
        );
      });
      controller.destroy();
    }
  });

  it('controller 生命周期：subscribe/destroy 幂等，销毁后忽略 action 与 effect', () => {
    const events: string[] = [];
    const controller = createSelectController({
      options: OPTIONS,
      onChange: (value) => events.push(`value:${String(value)}`),
      onOpenChange: (open) => events.push(`open:${String(open)}`),
    });
    let notified = 0;
    const unsubscribe = controller.subscribe(() => { notified += 1; });
    controller.dispatch({ type: 'open' });
    assert.equal(notified, 1);
    assert.deepEqual(events, ['open:true']);
    unsubscribe();
    controller.destroy();
    controller.destroy();
    assert.equal(controller.isDestroyed(), true);
    assert.equal(controller.dispatch({ type: 'select', index: 0 }), false);
    assert.equal(controller.getState().value, undefined);
    assert.deepEqual(events, ['open:true'], '销毁后不得再交付 effect');
  });

  it('controller 受控 props 更新不产生 effect，且不冒充用户选择', () => {
    const effects: SelectEffect[] = [];
    const controller = createSelectController({
      options: OPTIONS,
      value: 'a',
      onChange: (value) => effects.push({ type: 'value-changed', value }),
      onOpenChange: (open) => effects.push({ type: 'open-changed', open }),
    });
    controller.syncProps({
      options: OPTIONS,
      value: 'c',
      onChange: (value) => effects.push({ type: 'value-changed', value }),
      onOpenChange: (open) => effects.push({ type: 'open-changed', open }),
    });
    assert.deepEqual(controller.getState(), { value: 'c', open: false, activeIndex: 2 });
    assert.deepEqual(effects, []);
  });

  it('兼容包装 createSelectBehavior 仍保持旧 API 表面', () => {
    const changes: Array<string | number> = [];
    const behavior = createSelectBehavior({ options: [...OPTIONS], onChange: (value) => changes.push(value) });
    assert.equal(behavior.dispatch({ type: 'keydown', key: 'ArrowDown' }), true);
    assert.equal(behavior.getState().open, true);
    behavior.dispatch({ type: 'select', value: 'c' });
    assert.deepEqual(changes, ['c']);
    assert.equal(behavior.toProps().value, 'c');
  });
});

describe('select 声明式兼容层与无障碍语义', () => {
  it('label 与 combobox 关联且按钮拥有可访问名称；closed 时不输出 aria-activedescendant', () => {
    const html = renderToHtml(Select({ id: 'pick', label: '租户', options: [...OPTIONS], value: 'b' }), { eventHandlers: 'omit' });
    assert.match(html, /<label class="select__label" for="pick">租户<\/label>/);
    assert.match(html, /role="combobox"/);
    assert.match(html, /aria-label="租户"/);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /aria-activedescendant/);
    assert.match(html, /data-value="b"/);
  });

  it('open 时输出 aria-activedescendant 指向活动项，隐藏输入保持兼容', () => {
    const html = renderToHtml(
      Select({ id: 'pick', label: '租户', name: 'tenant', options: [...OPTIONS], value: 'c', open: true }),
      { eventHandlers: 'omit' },
    );
    assert.match(html, /aria-expanded="true"/);
    assert.match(html, /aria-activedescendant="pick-option-2"/);
    assert.match(html, /id="pick-option-2"/);
    assert.match(html, /data-active="true"/);
    assert.match(html, /<input type="hidden" data-select-value="true" name="tenant" value="c"\/>/);
  });
});