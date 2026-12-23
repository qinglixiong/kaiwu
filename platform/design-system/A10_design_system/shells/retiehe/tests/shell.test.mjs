/** retiehe 壳体单测：几何三方一致（geometry.mjs ↔ appearance.json ↔ look.css --rt-*）、能力声明过 schema 且底线不 unsupported、
 *  适配器渲染标记/降级页头/unsupported 抛错/跳转链接/无项目可渲染、客户端脚本语法与标记。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPageModel, h } from '#a01';
import { loadShellCapabilities, renderShellWithPort } from '#c05';
import {
  REGIONS, GEOMETRY, GEOMETRY_VARS, geometryValue, isCompact, createShellState,
  RETIEHE_SHELL_CONSTANTS, buildRetieheShellClientScript,
} from '../src/index.mjs';

const platformDir = fileURLToPath(new URL('../../../../..', import.meta.url));
const readText = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('区域词表＝topbar/fn-nav/mod-nav/content/overlay/mobile-tabbar', () => {
  assert.deepEqual([...REGIONS], ['topbar', 'fn-nav', 'mod-nav', 'content', 'overlay', 'mobile-tabbar']);
});

test('断点 650 是唯一视口换结构的点', () => {
  assert.equal(isCompact(650), true);
  assert.equal(isCompact(651), false);
  const wide = createShellState({ viewportWidth: 1440 });
  assert.equal(wide.mode, 'docked');
  assert.equal(wide.topbarHeight, 38);
  assert.equal(wide.fnWidth, 152);
  assert.equal(wide.modWidth, 152);
  const narrow = createShellState({ viewportWidth: 600 });
  assert.equal(narrow.mode, 'compact');
});

/* ── 几何三方对账：src/geometry.mjs ↔ appearance.json.geometry ↔ look.css --rt-* ── */
test('几何单一事实源＝壳自身：geometry.mjs 与 appearance.json 同形一致', () => {
  const appearance = JSON.parse(readText('../appearance.json'));
  assert.equal(appearance.geometrySource.kind, 'shell');
  assert.equal(appearance.geometrySource.file, 'src/geometry.mjs');
  assert.deepEqual(appearance.geometry, GEOMETRY);
});

test('look.css 顶部 --rt-* 私有变量与 geometry.mjs 取值逐一一致', () => {
  const css = stripCssComments(readText('../look.css'));
  const declared = Object.fromEntries(
    [...css.matchAll(/(--rt-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  );
  for (const [varName, path] of Object.entries(GEOMETRY_VARS)) {
    assert.equal(declared[varName], `${geometryValue(path)}px`, `look.css 缺/不一致 ${varName}`);
  }
});

/* ── 能力声明：过 schema；底线槽位/能力不 unsupported ── */
test('capabilities 通过 C05 能力声明加载校验（schema＋底线），12 槽全覆盖且底线不 unsupported', () => {
  const caps = JSON.parse(readText('../capabilities.json'));
  const contract = JSON.parse(readText('../../contract/shell-contract.json'));
  // 走 C05 正门加载：契约版本、12 槽全覆盖、状态/降级目标、底线不得 unsupported 全量校验
  const loaded = loadShellCapabilities(platformDir, 'retiehe');
  assert.equal(loaded.capabilities.shell, 'retiehe');
  assert.equal(caps.adapter, 'native');
  assert.equal(caps.contractVersion, contract.version);
  assert.equal(Object.keys(caps.slots).length, contract.slots.length);
  for (const sid of contract.slots.map((s) => s.id)) assert.ok(caps.slots[sid], `缺槽位 ${sid}`);
  for (const sid of contract.baseline.slots) {
    assert.notEqual(caps.slots[sid].state, 'unsupported', `底线槽位 ${sid} 不得 unsupported`);
  }
  for (const fid of contract.baseline.features) {
    assert.notEqual(caps.features[fid].state, 'unsupported', `底线能力 ${fid} 不得 unsupported`);
  }
});

/* ── 适配器渲染 ── */
const page = { id: 'demo', title: '演示页', icon: 'file', route: '/demo/business/m/demo' };
const project = { id: 'demo', title: '演示项目', shell: 'retiehe', theme: 'standard', sections: ['business'], modules: [{ id: 'm', title: '模块', section: 'business', pages: [page] }] };
const session = { user: { name: '测试员', username: 'tester' }, csrf: 'csrf' };
function renderModel(model, overrides = {}) {
  return renderShellWithPort({
    platformDir, mounted: [project], currentProject: project, currentPage: page, title: page.title,
    session, profileName: 'dev', flash: {}, pageModel: model, query: {}, defaultShell: 'console', ...overrides,
  });
}

test('适配器渲染：壳标记/跳转链接/槽位地标/双列导航/页头内联主内容/底部 Tab', () => {
  const model = createPageModel({
    id: 'demo', title: '演示页', description: '说明文字', requiredSlots: ['main'],
    actions: [h('button', { type: 'button' }, '主按钮')],
    content: [h('div', { class: 'app-body' }, '页面正文')],
    slots: { overlay: [h('div', { class: 'rt-dialog' }, '对话框')] },
  });
  const vnode = renderModel(model);
  assert.equal(vnode.tag, 'div');
  assert.equal(vnode.props.class, 'rt-shell');
  assert.equal(vnode.props['data-shell'], 'retiehe');
  assert.equal(vnode.props['data-seg'], 'l1');
  const html = JSON.stringify(vnode);
  // 首子节点＝跳转主内容链接
  const skip = vnode.children[0];
  assert.equal(skip.tag, 'a');
  assert.equal(skip.props.class, 'rt-skip');
  assert.equal(skip.props.href, '#rt-main');
  assert.equal(skip.children[0], '跳到主内容');
  for (const marker of ['rt-topbar', 'rt-brand', 'rt-project-switch', 'rt-icon-btn', 'rt-user', 'rt-nav', 'rt-nav-fn', 'rt-nav-mod', 'rt-fn-item', 'rt-mod-item', 'rt-main', 'rt-page-head', 'rt-page-title', 'rt-page-body', 'rt-overlay', 'rt-tabbar']) {
    assert.ok(html.includes(marker), `缺壳标记 ${marker}`);
  }
  assert.ok(html.includes('id":"rt-main"'));
  assert.ok(html.includes('演示页'));
  assert.ok(html.includes('说明文字'));
  assert.ok(html.includes('主按钮'));
  assert.ok(html.includes('对话框'));
  assert.ok(html.includes('data-rt-tab":"fn"'));
  assert.ok(html.includes('data-rt-tab":"mod"'));
  assert.ok(html.includes('data-rt-tab":"view"'));
  assert.ok(html.includes('data-rt-tab":"me"'));
  assert.ok(html.includes('?rt-fn=m&rt-seg=l2'));
});

test('query rt-fn + rt-seg=l2 时 data-seg=l2，模块项标记当前页', () => {
  const model = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: [h('div', {}, '正文')] });
  const vnode = renderModel(model, { query: { 'rt-fn': 'm', 'rt-seg': 'l2' } });
  assert.equal(vnode.props['data-seg'], 'l2');
  const html = JSON.stringify(vnode);
  assert.ok(html.includes('rt-mod-item is-active'));
  assert.ok(html.includes('aria-current":"page"'));
  // 窄屏「界面」Tab（rt-seg=l3）可直达主内容，且对应 Tab 标当前态；无查询默认 l1
  const viewVnode = renderModel(model, { query: { 'rt-seg': 'l3' } });
  assert.equal(viewVnode.props['data-seg'], 'l3');
  const viewHtml = JSON.stringify(viewVnode);
  assert.ok(viewHtml.includes('rt-tab is-active'));
  assert.ok(viewHtml.includes('?rt-seg=l3'));
  assert.equal(renderModel(model).props['data-seg'], 'l1');
});

test('unsupported 槽位：页面注入与 requiredSlots 均显式抛 ShellContractError', () => {
  const injected = createPageModel({ id: 'demo', title: 'x', requiredSlots: ['main'], content: [h('div')], slots: { notifications: [h('div', {}, '通知')] } });
  assert.throws(() => renderModel(injected), /不支持(页面注入)?槽位[：\s]*notifications/);
  const required = createPageModel({ id: 'demo', title: 'x', requiredSlots: ['footer'], content: [h('div')] });
  assert.throws(() => renderModel(required), /不支持页面所需槽位 footer/);
  const owned = createPageModel({ id: 'demo', title: 'x', requiredSlots: ['main'], content: [h('div')], slots: { 'primary-nav': [h('a', {}, 'x')] } });
  assert.throws(() => renderModel(owned), /由 retiehe 壳自有/);
});

test('无当前项目（首页/通知页）也能渲染：导航为空、品牌回落标题/开物、项目切换容器保留', () => {
  const model = createPageModel({ id: 'home', title: '开物', requiredSlots: ['main'], content: [h('div', { class: 'app-card' }, '空')] });
  const vnode = renderShellWithPort({
    platformDir, mounted: [], currentProject: null, currentPage: null, title: '开物',
    session: null, profileName: 'dev', flash: {}, pageModel: model, query: {}, defaultShell: 'retiehe',
  });
  const html = JSON.stringify(vnode);
  assert.ok(html.includes('rt-shell'));
  assert.ok(html.includes('rt-project-switch'));
  assert.ok(html.includes('rt-nav'));
  assert.ok(html.includes('rt-main'));
  assert.ok(html.includes('开物'));
  assert.ok(html.includes('未登录'));
});

/* ── 客户端脚本：语法合法、含 rt-shell / theme-toggle 标记 ── */
test('客户端脚本可被 new Function 语法校验，含壳选择器与主题切换动作', () => {
  const script = buildRetieheShellClientScript();
  assert.doesNotThrow(() => { new Function(script); });
  assert.ok(script.includes(RETIEHE_SHELL_CONSTANTS.selectors.shell));
  assert.ok(script.includes('theme-toggle'));
  assert.ok(script.includes('hs.theme'));
});
