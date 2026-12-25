// I03 组件一致性验收（Button 垂直样板，S41）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02 交互行为 / A03 状态模型 /
//       APG 无障碍与 WCAG 对比度 / 视觉回归基线 / supported 能力预览与测试覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Button, STANDARD_COMPONENTS } from '#a01';
import { createButtonController } from '#a02';
import { initialButtonState, buttonReducer, buttonActions, selectButtonBusy } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildButtonSnapshot, baselineFile, skeletonRoot } from '../button-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/button/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

/* 显式测试引用：R-CN-26 逐个核对（新增 supported 能力/预览必须同步补测试） */
const PREVIEW_IDS = [
  'base',
  'variant-solid',
  'variant-plain',
  'variant-text',
  'tone-brand',
  'tone-danger',
  'tone-success',
  'tone-warning',
  'tone-info',
  'size-sm',
  'size-md',
  'size-lg',
  'state-default',
  'state-hover',
  'state-active',
  'state-focus-visible',
  'state-disabled',
  'state-loading',
  'icon-start',
  'icon-end',
  'icon-only',
  'keyboard-enter-space',
  'a11y-focus-visible',
  'loading-activation-lock',
  'navigation-href',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'variant.solid',
  'variant.plain',
  'variant.text',
  'tone.brand',
  'tone.danger',
  'tone.success',
  'tone.warning',
  'tone.info',
  'size.sm',
  'size.md',
  'size.lg',
  'state.default',
  'state.hover',
  'state.active',
  'state.focus-visible',
  'state.disabled',
  'state.loading',
  'icon.start',
  'icon.end',
  'icon-only',
  'keyboard.enter-space',
  'a11y.focus-visible',
  'loading.activation-lock',
  'navigation.href',
];

function html(props, content) {
  return renderVNodeToString(Button(props, content));
}

function colorOf(manifestTokens, name) {
  const token = manifestTokens.find((t) => t.name === name);
  return token ? token.value : null;
}

function parseHex(hex) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const s = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}

function luminance(rgb) {
  const v = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'button');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.ok(manifest.version === readJson(path.join(manifestDir, 'passport.json')).version);

  const contract = contracts.button;
  assert.equal(contract.manifestRef, 'button/default');
  assert.equal(contract.apg, manifest.a11y.apg);
  assert.deepEqual([...contract.slots].sort(), [...manifest.slots].sort());
  assert.deepEqual([...contract.nameFrom].sort(), [...manifest.a11y.nameFrom].sort());
  for (const attr of ['data-variant', 'data-tone', 'data-size', 'data-state']) {
    assert.ok(contract.dataAttributes.includes(attr), `A01 契约应声明 ${attr}`);
  }

  const caps = manifest.capabilityMatrix;
  assert.deepEqual(
    manifest.previews.map((p) => p.id).sort(),
    [...PREVIEW_IDS].sort(),
  );
  assert.deepEqual(
    Object.entries(caps).filter(([, v]) => v === 'supported').map(([k]) => k).sort(),
    [...SUPPORTED_CAPABILITIES].sort(),
  );
  for (const [field, prefix] of [
    ['variants', 'variant'],
    ['tones', 'tone'],
    ['sizes', 'size'],
    ['states', 'state'],
  ]) {
    for (const v of manifest[field]) {
      assert.equal(caps[`${prefix}.${v}`], 'supported', `${field}=${v} 必须为 supported`);
    }
  }
  for (const [key, status] of Object.entries(caps)) {
    if (status !== 'supported') continue;
    const p = manifest.previews.find((x) => x.capability === key);
    assert.ok(p, `supported 能力 ${key} 缺清单预览`);
  }
  for (const token of manifest.tokens) {
    assert.match(token, /^--button-/);
  }
  assert.equal(STANDARD_COMPONENTS.button, Button);
});

test('声明式 API：默认/禁用/加载/图标/仅图标与非法属性', () => {
  const def = html({}, '保存');
  assert.match(def, /<button[^>]*class="button"/);
  assert.match(def, /data-variant="solid"/);
  assert.match(def, /data-tone="brand"/);
  assert.match(def, /data-size="md"/);
  assert.match(def, /data-state="default"/);
  assert.match(def, /type="button"/);
  assert.match(def, /<span class="button__label">保存<\/span>/);
  assert.doesNotMatch(def, /disabled/);
  assert.doesNotMatch(def, /aria-busy/);

  for (const v of manifest.variants) assert.match(html({ variant: v }, '按钮'), new RegExp(`data-variant="${v}"`));
  for (const t of manifest.tones) assert.match(html({ tone: t }, '按钮'), new RegExp(`data-tone="${t}"`));
  for (const s of manifest.sizes) assert.match(html({ size: s }, '按钮'), new RegExp(`data-size="${s}"`));

  const disabled = html({ disabled: true }, '保存');
  assert.match(disabled, /disabled/);
  assert.match(disabled, /data-state="disabled"/);
  assert.doesNotMatch(disabled, /aria-busy/);

  const loading = html({ loading: true }, '保存中');
  assert.match(loading, /aria-busy="true"/);
  assert.match(loading, /aria-disabled="true"/);
  assert.match(loading, /data-state="loading"/);
  assert.doesNotMatch(loading, / disabled/);
  assert.match(loading, /class="button__spinner"/);

  const iconStart = html({ icon: 'save' }, '保存');
  assert.match(iconStart, /href="#icon-save"/);
  assert.ok(iconStart.indexOf('button__icon') < iconStart.indexOf('button__label'));

  const iconEnd = html({ icon: 'arrow-right', iconPosition: 'end' }, '下一步');
  assert.match(iconEnd, /href="#icon-arrow-right"/);
  assert.ok(iconEnd.indexOf('button__label') < iconEnd.indexOf('button__icon'));

  const iconOnly = html({ icon: 'check', 'aria-label': '确认' }, undefined);
  assert.match(iconOnly, /aria-label="确认"/);
  assert.match(iconOnly, /data-icon-only="true"/);
  assert.doesNotMatch(iconOnly, /button__label/);

  assert.throws(() => Button({ unknown: true }, '保存'), /未登记属性/);
  assert.throws(() => Button({ variant: 'primary' }, '保存'), /不在标准取值内/);
  assert.throws(() => Button({ size: 'xl' }, '保存'), /不在标准取值内/);
  assert.throws(() => Button({ tone: 'pink' }, '保存'), /不在标准取值内/);
  assert.throws(() => Button({ icon: 'check' }, undefined), /可读名称/);
  assert.throws(() => Button({}, ''), /可读名称/);
  assert.throws(() => Button({ onClick: true }, '保存'), /必须是函数/);
  assert.throws(() => Button({ label: '一' }, '二'), /二选一/);
  const link = html({ href: '/docs/', target: '_blank' }, '查看文档');
  assert.match(link, /<a[^>]*class="button"/);
  assert.match(link, /href="\/docs\/"/);
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  assert.doesNotMatch(link, /<button/);
  const disabledLink = html({ href: '/docs/', disabled: true }, '查看文档');
  assert.match(disabledLink, /<a[^>]*aria-disabled="true"/);
  assert.doesNotMatch(disabledLink, /href=/);
  const hooked = html({ 'data-dialog-open': 'create' }, '新建');
  assert.match(hooked, /data-dialog-open="create"/);
  assert.throws(() => Button({ href: '' }, '查看'), /href/);
  assert.throws(() => Button({ icon: '' }, '保存'), /非空图标名/);
});

test('A03 状态模型与 A02 控制器：按压/键盘/禁用/加载语义', () => {
  const s0 = initialButtonState;
  assert.equal(buttonReducer(s0, buttonActions.press()).pressed, true);
  const s1 = buttonReducer(s0, buttonActions.press());
  assert.equal(buttonReducer(s1, buttonActions.press()), s1);
  const s2 = buttonReducer(s1, buttonActions.release());
  assert.equal(s2.pressed, false);
  const s3 = buttonReducer(s0, buttonActions.loading(true));
  assert.equal(s3.loading, true);
  assert.equal(buttonReducer(s3, buttonActions.loading(true)), s3);
  assert.equal(selectButtonBusy(s3, {}), true);
  assert.equal(selectButtonBusy(s0, { disabled: true }), true);
  assert.equal(selectButtonBusy(s0, {}), false);

  const calls = [];
  const ctrl = createButtonController({ id: 'save-btn', onClick: (info) => calls.push(info) });
  assert.equal(ctrl.getState().pressed, false);
  assert.equal(ctrl.dispatch({ type: 'press', source: 'pointer' }), true);
  assert.equal(ctrl.getState().pressed, true);
  assert.equal(ctrl.dispatch({ type: 'release', source: 'pointer' }), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { id: 'save-btn', source: 'pointer' });

  // APG：Enter 在 keydown 激活；Space 在 keydown 按压、keyup 激活
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Enter' }), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].source, 'keyboard');
  assert.equal(ctrl.dispatch({ type: 'keydown', key: ' ' }), true);
  assert.equal(ctrl.getState().pressed, true);
  assert.equal(calls.length, 2);
  assert.equal(ctrl.dispatch({ type: 'keyup', key: ' ' }), true);
  assert.equal(ctrl.getState().pressed, false);
  assert.equal(calls.length, 3);

  // 加载中：保留焦点（不设 disabled，只由 A01 输 aria-*），阻止重复激活
  ctrl.setProps({ loading: true });
  assert.equal(ctrl.getState().loading, true);
  ctrl.dispatch({ type: 'keydown', key: 'Enter' });
  ctrl.dispatch({ type: 'press', source: 'pointer' });
  ctrl.dispatch({ type: 'release', source: 'pointer' });
  assert.equal(calls.length, 3);
  // 禁用：同样阻止激活
  ctrl.setProps({ loading: false, disabled: true });
  ctrl.dispatch({ type: 'keydown', key: 'Enter' });
  ctrl.dispatch({ type: 'press', source: 'pointer' });
  ctrl.dispatch({ type: 'release', source: 'pointer' });
  assert.equal(calls.length, 3);
  ctrl.destroy();
});

test('每个预览由生产路径渲染，且与视觉回归基线逐字节一致', async () => {
  const { snapshot, text } = await buildButtonSnapshot();
  const baseline = fs.readFileSync(baselineFile, 'utf8');
  assert.equal(
    text,
    baseline,
    '视觉回归基线不一致：确认 Button 结构/外观/清单改动是有意的后，运行 node quality/I03_test/tests/update-button-visual-baseline.mjs 更新基线并审阅 diff',
  );
  assert.equal(snapshot.schema, 'component-visual-baseline/1');
  assert.equal(snapshot.component, 'button');
  assert.deepEqual(Object.keys(snapshot.previews).sort(), [...PREVIEW_IDS].sort());
  for (const [id, item] of Object.entries(snapshot.previews)) {
    assert.ok(item.html.includes('class="button"'), `预览 ${id} 必须由生产 Button 渲染`);
    assert.ok(SUPPORTED_CAPABILITIES.includes(item.capability), `预览 ${id} 的 capability 必须为 supported`);
  }
  // 每个 supported 维度值都在预览中真实渲染
  for (const v of manifest.variants) assert.ok(snapshot.previews[`variant-${v}`]?.html.includes(`data-variant="${v}"`));
  for (const t of manifest.tones) assert.ok(snapshot.previews[`tone-${t}`]?.html.includes(`data-tone="${t}"`));
  for (const s of manifest.sizes) assert.ok(snapshot.previews[`size-${s}`]?.html.includes(`data-size="${s}"`));
  for (const st of manifest.states) assert.ok(snapshot.previews[`state-${st}`]?.capability === `state.${st}`);
});

test('无障碍契约与 WCAG 对比度令牌', () => {
  const a11y = manifest.a11y;
  assert.equal(a11y.apg, 'button');
  assert.deepEqual(a11y.nameFrom, ['content', 'aria-label']);
  const kb = a11y.keyboard.join('\n');
  for (const word of ['Tab', 'Enter', 'Space', 'aria-busy', 'aria-disabled', 'focus-visible', 'disabled']) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [':focus-visible', 'aria-busy="true"', 'aria-disabled="true"', ':disabled', 'prefers-reduced-motion']) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }

  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  const tokens = readJson(path.join(a10, 'tokens/generated/manifest.json')).tokens;
  const resolve = (v) => {
    const m = /^var\((--[a-z0-9-]+)\)$/.exec(String(v || ''));
    return m ? colorOf(tokens, m[1]) : v;
  };
  const contrastOf = (fgRef, bgRef) => {
    const fg = parseHex(resolve(fgRef));
    const bg = parseHex(resolve(bgRef));
    assert.ok(fg && bg, `令牌无法解析为十六进制颜色：${fgRef} / ${bgRef}`);
    return contrast(fg, bg);
  };
  for (const [tone, pair] of Object.entries(appearance.tone || {})) {
    if (pair === 'not-applicable') continue;
    assert.ok(contrastOf(pair.fg, pair.bg) >= 4.5, `tone.${tone} 对比度应 ≥ 4.5:1`);
  }
  const base = appearance.states.default;
  for (const state of ['default', 'hover', 'active', 'loading']) {
    const spec = appearance.states[state];
    const bg = spec['root.bg'];
    if (bg) assert.ok(contrastOf(base['root.fg'], bg) >= 4.5, `state.${state} 对比度应 ≥ 4.5:1`);
  }
  const surface = colorOf(tokens, '--color-bg-surface');
  const focus = parseHex(resolve(appearance.states['focus-visible']['root.ring']));
  assert.ok(focus && surface && contrast(focus, parseHex(surface)) >= 3, 'focus-visible 焦点环对比度应 ≥ 3:1');
});