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
  // 底部 Tab 按原版：图标+文字；我的直接打开设置中心（不再 details 菜单）
  assert.ok(html.includes('rt-tab-label'), '底部 Tab 应有图标 + 文字');
  assert.ok(html.includes('#icon-layers') && html.includes('#icon-list') && html.includes('#icon-panel-right') && html.includes('#icon-user'), '底部 Tab 四图标应齐全');
  assert.ok(html.includes('data-rt-tab":"me","data-settings-action":"open"'), '我的应直接打开设置中心（个人中心）');
  assert.ok(!html.includes('rt-tab-me'), '不应保留旧 details 式我的菜单');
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

test('窄屏分段归位：当前打开页面属于模块 m 时，功能/模块入口都归位到 m；选页面后进入界面分段 l3', () => {
  const model = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: [h('div', {}, '正文')] });
  const other = { id: 'other', title: '另一模块', section: 'business', pages: [{ id: 'x', title: '页', icon: 'file', route: '/demo/business/other/x' }] };
  const project2 = { ...project, modules: [project.modules[0], other] };
  const vnode = renderModel(model, { currentProject: project2, query: { 'rt-fn': 'other', 'rt-seg': 'l2' } });
  const html = JSON.stringify(vnode);
  // 浏览的是 other，但底部「功能/模块」归位到当前打开页面所在模块 m（对齐原版 selectMobileSeg）
  assert.ok(html.includes('?rt-seg=l1&rt-fn=m'), '功能入口应归位到当前打开模块 m');
  assert.ok(html.includes('?rt-seg=l2&rt-fn=m'), '模块入口应归位到当前打开模块 m');
  assert.ok(html.includes('href":"/demo/business/other/x"'), '页面链接保持干净 path，窄屏进入 l3 由壳客户端脚本处理');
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

/* ── 参考源实测基线（R-DS-18）：不得以壳内三方自洽代替参考源保真 ── */
test('参考基线冻结自原版实测：证据 sha256 完整，geometry 与 GEOMETRY/appearance/look 逐项一致', () => {
  const baseline = JSON.parse(readText('../reference-baseline.json'));
  assert.equal(baseline.$schema, 'a10/shell-reference-baseline@1');
  assert.equal(baseline.shell, 'retiehe');
  assert.ok(Array.isArray(baseline.reference?.evidence) && baseline.reference.evidence.length >= 4, '缺原版参考文件证据');
  for (const ev of baseline.reference.evidence) {
    assert.ok(ev.file && /^[0-9a-f]{64}$/.test(ev.sha256 || ''), `参考证据缺 file/sha256：${JSON.stringify(ev)}`);
  }
  assert.deepEqual(baseline.geometry, GEOMETRY);
  assert.deepEqual(baseline.geometryVars, Object.fromEntries(Object.entries(GEOMETRY_VARS).map(([k, v]) => [k, v[0]])));
  const appearance = JSON.parse(readText('../appearance.json'));
  assert.deepEqual(appearance.geometry, baseline.geometry);
  const css = stripCssComments(readText('../look.css'));
  for (const [varName, key] of Object.entries(baseline.geometryVars)) {
    assert.match(css, new RegExp(`${varName}\\s*:\\s*${baseline.geometry[key]}px;`), `look.css ${varName} 与参考基线不一致`);
  }
  const diffs = (baseline.knownDiffs || []).map((d) => d.item);
  assert.ok(diffs.includes('navigation.transitionMs'), '原版 180ms 到动效令牌 150ms 的差异须登记');
  assert.ok(diffs.includes('navigation.rowRadius'), '原版 6px 圆角到语义令牌的差异须登记');
  assert.equal(baseline.internalizationMode, 'source-replica', '自有可读源码项目必须声明源码级复刻模式');
  assert.ok(Array.isArray(baseline.sourceMapping) && baseline.sourceMapping.length >= 4, '源码级复刻须有源码→实现映射');
  assert.equal(baseline.mobileTabbar?.items?.join(','), 'fn,mod,view,me');
  assert.equal(baseline.mobileTabbar?.meAction, 'open-settings');
  assert.equal(baseline.mobileScroll?.tabHomeResetsToOpenModule, true);
});

test('视觉保真不变量：原版实测的双列宽度断点/28px 整行导航/列表 reset/浮层脱离网格/壳根字体走 A10', () => {
  const baseline = JSON.parse(readText('../reference-baseline.json'));
  const css = stripCssComments(readText('../look.css'));
  const norm = css.replace(/\s+/g, ' ');
  const block = (selector) => {
    const start = norm.indexOf(`${selector}{`);
    if (start < 0) return '';
    let depth = 0;
    for (let i = start + selector.length; i < norm.length; i += 1) {
      if (norm[i] === '{') depth += 1;
      else if (norm[i] === '}') {
        depth -= 1;
        if (depth === 0) return norm.slice(start + selector.length + 1, i);
      }
    }
    return '';
  };
  // 原版响应式列宽：≤1200→136、≤900→124、≤650 移动端
  assert.match(norm, /@media \(max-width:1200px\)\{[\s\S]*?grid-template-columns:136px 136px minmax\(0,1fr\)/, '缺 ≤1200 列宽 136px');
  assert.match(norm, /@media \(max-width:900px\)\{[\s\S]*?grid-template-columns:124px 124px minmax\(0,1fr\)/, '缺 ≤900 列宽 124px');
  assert.ok(norm.includes('@media (max-width:650px){'), '缺 650px 移动端断点');
  assert.equal(baseline.responsive.narrow1200.navWidth, 136);
  assert.equal(baseline.responsive.narrow900.navWidth, 124);
  // 导航列表 reset：不得出现浏览器默认圆点/缩进
  assert.match(norm, /\.rt-nav ul,\.rt-nav li,\.rt-nav p,\.rt-nav section\{margin:0;padding:0;list-style:none\}/, '导航缺列表 reset');
  // 导航行：原版 28px 高、左右 margin 6、padding 0 6、整行宽 calc(100% - 12px)、动效令牌
  const navRule = block('.rt-fn-item,.rt-mod-item');
  assert.ok(navRule, '缺 .rt-fn-item/.rt-mod-item 规则');
  assert.ok(navRule.includes('height:28px'), '导航行高应为 28px');
  assert.ok(navRule.includes('width:calc(100% - 12px)'), '导航行应整行宽 calc(100% - 12px)');
  assert.ok(navRule.includes('margin:0 6px'), '导航行左右 margin 应为 6px');
  assert.ok(navRule.includes('padding:0 6px'), '导航行左右 padding 应为 6px');
  assert.ok(navRule.includes('transition:background-color var(--motion-duration-base)'), '导航过渡须走 A10 动效令牌');
  // 选中态整行品牌底 + 对比文字令牌，不靠只包文字的背景
  const activeRule = block('.rt-fn-item.is-active,.rt-mod-item.is-active,.rt-mod-item[aria-current="page"]');
  assert.ok(activeRule.includes('background:var(--color-shell-sidebar-active)'), '选中态须整行使用语义背景');
  // 浮层脱离网格流，避免作为 grid 子项占走主区高度
  const overlayRule = block('.rt-overlay');
  assert.ok(overlayRule.includes('position:absolute'), '.rt-overlay 必须绝对定位脱离网格流');
  assert.equal(baseline.layout.overlayInGridFlow, false);
  // 壳根字体显式消费 A10 正文令牌；壳样式不得声明全局 html/body 基础规则
  assert.ok(block('.rt-shell').includes('font:var(--text-body)'), '壳根须显式继承 A10 --text-body');
  assert.ok(!/(^|[};{\n])\s*(?:html|body)(?=\s*[,{])/.test(css), '壳 look.css 不得声明裸 html/body');
  assert.ok(!/border-radius\s*:\s*\d+px/.test(css), '壳 look.css 圆角须走语义令牌，不得写裸圆角');
  // 小屏底部 Tab 按原版源码级复刻：图标+文字、激活指示条、图标位移缩放、安全区、投影、内部滚动与底部留白
  const mobileBlock = norm.slice(norm.indexOf('@media (max-width:650px){'));
  assert.ok(mobileBlock.includes('padding-bottom:env(safe-area-inset-bottom,0px)'), '底部 Tab 缺安全区底部留白');
  assert.ok(mobileBlock.includes('padding-bottom:calc(var(--rt-tabbar-h) + 10px)'), '移动滚动容器底部应留 tabbar + 10px');
  assert.ok(mobileBlock.includes('box-shadow:var(--elevation-raised)'), '底部 Tab 缺上投影令牌');
  assert.ok(mobileBlock.includes('z-index:var(--z-sticky)'), '底部 Tab 层级须走 --z-sticky');
  assert.ok(mobileBlock.includes('overflow-y:auto'), '移动内容应为内部纵向滚动容器');
  assert.ok(mobileBlock.includes('animation:rt-item-in'), '移动列表项缺入场动效');
  const tabRule = block('.rt-tab');
  const iconRule = block('.rt-tab.is-active .rt-icon');
  assert.ok(tabRule.includes('flex:1 1 0%'), '底部 Tab 应四等分 flex:1 1 0%');
  assert.ok(tabRule.includes('font:var(--text-caption)'), '底部 Tab 文字应走 A10 caption 字号');
  assert.ok(iconRule.includes('transform:translateY(-1px) scale(1.06)'), '激活图标应位移放大');
  assert.ok(block('.rt-tab.is-active::before').includes('width:16px'), '激活指示条应 16px 宽');
  assert.ok(!css.includes('rt-tab-me'), '不应保留旧我的菜单样式');
});
