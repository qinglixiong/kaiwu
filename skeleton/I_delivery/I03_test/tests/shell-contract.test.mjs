// I03 跨层契约测试 · 壳槽位契约（App Shell Named Slots + Capability Declaration）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_CONTRACT } from '#a10';
import { createPageModel, validatePageModel, h } from '#a01';
import { renderVNodeToString } from '#a08';
import { validate } from '../../../J_governance/J03_rules/门禁/lib/schema-lite.mjs';
import { renderShellWithPort, ShellContractError } from '#c05';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const A10 = path.join(skeletonRoot, 'A_client/A10_design_system');
const contractPath = path.join(A10, 'shells/contract/shell-contract.json');
const schemaPath = path.join(A10, 'shells/contract/shell-capabilities.schema.json');

test('槽位契约唯一源：12 个标准槽位、id 唯一、main 必填、无隐式降级', () => {
  const c = SHELL_CONTRACT;
  assert.equal(c.$schema, 'a10/shell-contract@1');
  assert.match(c.version, /^\d+\.\d+\.\d+$/);
  assert.equal(c.slots.length, 12);
  assert.equal(new Set(c.slots.map((s) => s.id)).size, 12);
  assert.deepEqual(c.requiredSlots, ['main']);
  assert.equal(c.policies.unknownSlot, 'error');
  assert.equal(c.policies.implicitFallback, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(contractPath, 'utf8')), c);
});

test('每套已登记壳的能力声明覆盖全部槽位并通过 schema；缺槽/未知槽/隐式降级均被拒', () => {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ids = SHELL_CONTRACT.slots.map((s) => s.id);
  const shellsDir = path.join(A10, 'shells');
  const shells = fs.readdirSync(shellsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
    .map((e) => e.name).sort();
  assert.ok(shells.length >= 2);
  for (const name of shells) {
    const cap = JSON.parse(fs.readFileSync(path.join(shellsDir, name, 'capabilities.json'), 'utf8'));
    assert.deepEqual(validate(cap, schema), [], `${name} 未过能力声明 schema`);
    assert.equal(cap.shell, name);
    assert.equal(cap.contractVersion, SHELL_CONTRACT.version);
    for (const id of ids) assert.ok(id in cap.slots, `${name} 缺槽位声明 ${id}`);
    for (const req of SHELL_CONTRACT.requiredSlots) assert.equal(cap.slots[req].state, 'provided', `${name} 必填槽 ${req} 须 provided`);
    for (const [sid, c] of Object.entries(cap.slots)) {
      if (c.state === 'degraded') {
        assert.ok(c.degradation && ids.includes(c.degradation.target) && c.degradation.target !== sid);
        assert.equal(cap.slots[c.degradation.target].state, 'provided');
      } else {
        assert.equal(c.degradation, undefined);
      }
    }
    assert.ok(validate({ ...cap, slots: { ...cap.slots, unknown: { state: 'provided' } } }, schema).length > 0, '未知槽位应被 schema 拒绝');
    const missing = { ...cap, slots: { ...cap.slots } };
    delete missing.slots.main;
    assert.ok(validate(missing, schema).length > 0, '缺槽位应被 schema 拒绝');
  }
});

test('页面模型可脱离壳构造并通过契约校验；壳布局类一律拒绝', () => {
  const model = createPageModel({
    id: 'demo',
    title: '演示页',
    chrome: 'shell',
    requiredSlots: ['main'],
    content: [h('section', { class: 'app-page' }, [h('p', {}, 'hello')])],
  });
  assert.deepEqual(validatePageModel(model), []);
  assert.ok(validatePageModel({ ...model, content: [h('div', { class: 'hs-canvas' })] }).some((e) => e.includes('壳布局类')));
  assert.ok(validatePageModel({ ...model, content: [h('div', { class: 'hs-page-head' })] }).some((e) => e.includes('壳布局类')));
});

/* ── 同一套壳契约测试：console 与 cooladmin 双跑 ── */
const SHELLS = ['console', 'cooladmin'];
const SHELL_MARKERS = {
  console: ['hs-shell', 'hs-rail', 'hs-tabstrip'],
  cooladmin: ['ca-layout', 'data-slot="brand"', 'data-slot="primary-nav"', 'data-slot="user-menu"', 'data-slot="main"'],
};
const SAMPLE_PROJECT = (shell) => ({
  id: 'demo',
  title: '演示项目',
  shell,
  appearance: shell === 'cooladmin' ? 'admin-blue' : 'standard',
  runtime: 'host',
  sections: ['business'],
  modules: [{ section: 'business', title: '业务模块', icon: 'folder', pages: [{ title: '示例页', route: '/demo/business/demo/page', icon: 'file' }] }],
});
const sampleModel = () => createPageModel({
  id: 'demo-page',
  title: '示例页',
  chrome: 'shell',
  description: '用于双壳契约测试的页面模型',
  requiredSlots: ['main', 'overlay'],
  actions: [h('a', { class: 'button', 'data-variant': 'solid', 'data-tone': 'brand', 'data-size': 'sm', href: '#act', 'data-testid': 'action-marker' }, '动作')],
  content: [h('section', { 'data-testid': 'content-marker' }, [h('p', {}, '页面正文')])],
  slots: { overlay: [h('div', { 'data-testid': 'overlay-marker' }, '浮层内容')] },
});
const renderFor = (shell, pageModel, extra = {}) => {
  const project = SAMPLE_PROJECT(shell);
  return renderShellWithPort({
    skeletonDir: skeletonRoot,
    pageModel,
    currentProject: project,
    currentPage: project.modules[0].pages[0],
    mounted: [project, { id: 'console', title: '验收台', runtime: 'standalone', entry: '/console/' }],
    title: '示例页',
    session: { user: { name: '管理员', username: 'admin' }, csrf: 'test-csrf' },
    profileName: 'dev',
    defaultShell: 'console',
    defaultAppearance: 'standard',
    ...extra,
  });
};

test('壳契约双跑：console 与 cooladmin 使用同一页面模型渲染出各自主结构与槽位标记', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, sampleModel()));
    for (const marker of SHELL_MARKERS[shell]) assert.ok(html.includes(marker), `${shell} 缺结构标记 ${marker}`);
    assert.ok(html.includes('data-testid="content-marker"'), `${shell} 未渲染页面正文`);
    assert.ok(html.includes('data-testid="action-marker"'), `${shell} 未渲染页面级动作`);
    assert.ok(html.includes('data-testid="overlay-marker"'), `${shell} 未渲染 overlay 槽位`);
    assert.ok(html.includes('/demo/business/demo/page'), `${shell} 未渲染主导航链接`);
  }
});

test('壳契约双跑：槽位能力声明与实际渲染一致（降级/不支持槽位显式处理，不静默丢内容）', () => {
  for (const shell of SHELLS) {
    const cap = JSON.parse(fs.readFileSync(path.join(A10, 'shells', shell, 'capabilities.json'), 'utf8'));
    // 1) unsupported 槽位：requiredSlots 与页面注入两条路径都必须显式报错
    const unsupported = Object.entries(cap.slots).find(([, c]) => c.state === 'unsupported')?.[0];
    assert.ok(unsupported, `${shell} 至少应有一个 unsupported 槽位用于验证显式失败`);
    assert.throws(() => renderFor(shell, createPageModel({
      id: 'need-unsupported', title: '不支持槽位', chrome: 'shell', requiredSlots: ['main', unsupported],
      content: [h('p', {}, 'x')],
    })), (e) => e instanceof ShellContractError && e.message.includes(unsupported), `${shell} requiredSlots 含 unsupported 未报错`);
    assert.throws(() => renderFor(shell, createPageModel({
      id: 'inject-unsupported', title: '注入不支持槽位', chrome: 'shell', requiredSlots: ['main'],
      slots: { [unsupported]: [h('div', {}, 'x')] }, content: [h('p', {}, 'x')],
    })), (e) => e instanceof ShellContractError && e.message.includes(unsupported), `${shell} 注入 unsupported 槽位未报错`);
    // 2) 壳自有槽位不得由页面注入
    assert.throws(() => renderFor(shell, createPageModel({
      id: 'inject-owned', title: '注入自有槽位', chrome: 'shell', requiredSlots: ['main'],
      slots: { main: [h('div', {}, 'x')] }, content: [h('p', {}, 'x')],
    })), (e) => e instanceof ShellContractError || e instanceof Error, `${shell} 允许页面注入壳自有 main 槽位`);
    // 3) degraded 槽位必须按声明降级到目标槽（cooladmin：page-header → main inline；project-switcher → topbar replace）
    for (const [sid, c] of Object.entries(cap.slots)) {
      if (c.state !== 'degraded') continue;
      const html = renderVNodeToString(renderFor(shell, sampleModel()));
      if (shell === 'cooladmin' && sid === 'page-header') {
        assert.ok(html.indexOf('data-slot="main"') < html.indexOf('data-slot="page-header"'), 'page-header 应内联降级到 main');
      }
      if (shell === 'cooladmin' && sid === 'project-switcher') {
        assert.ok(html.indexOf('data-slot="topbar"') < html.indexOf('data-slot="project-switcher"'), 'project-switcher 应替换降级到 topbar');
        assert.ok(html.indexOf('data-slot="project-switcher"') < html.indexOf('data-slot="tabs"'), 'project-switcher 应位于 topbar 内而非 tabs 之后');
      }
    }
  }
});

test('页面模型跨壳验证：同一份驾驶舱形态页面模型在 console / cooladmin 下渲染，无页面代码分叉', () => {
  // 与 projects/cockpit/shared/ui/kit.mjs 的 pageModel() 产物同形：标题/说明/页头动作/正文/浮层对话框槽位
  const cockpitModel = createPageModel({
    id: 'ledger',
    title: '流水台账',
    chrome: 'shell',
    description: '先选项目，再按类别、状态或关键词查找流水。',
    requiredSlots: ['main', 'overlay'],
    actions: [h('a', { class: 'button', 'data-variant': 'solid', 'data-tone': 'brand', 'data-size': 'sm', href: '#create', 'data-testid': 'ledger-action' }, '登记一条')],
    content: [
      h('div', { class: 'hs-view-bar', 'data-testid': 'ledger-viewbar' }, [h('span', {}, '全部 · 未完成 · 已完成')]),
      h('section', { class: 'hs-stack', 'data-testid': 'ledger-table' }, [h('p', {}, '流水表格占位')]),
    ],
    slots: { overlay: [h('div', { class: 'hs-dialog-positioner', 'data-testid': 'ledger-dialog' }, '登记流水对话框')] },
  });
  const rendered = Object.fromEntries(SHELLS.map((shell) => [shell, renderVNodeToString(renderFor(shell, cockpitModel))]));
  for (const shell of SHELLS) {
    assert.ok(rendered[shell].includes('data-testid="ledger-table"'), `${shell} 未渲染驾驶舱页面正文`);
    assert.ok(rendered[shell].includes('data-testid="ledger-action"'), `${shell} 未渲染驾驶舱页头动作`);
    assert.ok(rendered[shell].includes('data-testid="ledger-dialog"'), `${shell} 未渲染驾驶舱浮层槽位`);
  }
  // cooladmin 的 page-header 降级到 main 内联：标题/说明/动作出现在 main 槽位内
  assert.ok(rendered.cooladmin.indexOf('data-slot="main"') < rendered.cooladmin.indexOf('data-slot="page-header"'), 'cooladmin 应将页头内联降级到 main');
  assert.ok(rendered.cooladmin.includes('流水台账') && rendered.cooladmin.includes('先选项目'), 'cooladmin 未渲染驾驶舱页头标题/说明');
  assert.notEqual(rendered.console, rendered.cooladmin, '两套壳应产出不同布局结构');
});
