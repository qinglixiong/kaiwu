import { describe, it } from 'node:test';
import { SHELL_AXIS_GEOMETRY, SHELL_GEOMETRY_RATIO_T, containerGeometryOf } from '../src/index.ts';
import { SHELL_INSERT_UNIT_PX } from '../../shell-layout/src/index.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_FEATURES,
  BASELINE_SLOTS,
  SHELL_FEATURES,
  SHELL_SLOT_DEFINITIONS,
  SHELL_SLOT_GROUPS,
  SHELL_SLOT_IDS,
  SHELL_SLOTS_SCHEMA_ID,
  SHELL_SLOT_ANCHOR_ATTRIBUTE,
  slotAnchorSelector,
  placementFor,
  preflightShellSwitch,
  presentationById,
  presentationFor,
  resolveShellSlot,
  surfaceRequirementOf,
  withSurfaceMinimum,
  shellSlotDefinition,
  slotsInRegion,
  validateShellLayout,
  type ShellLayoutDeclaration,
} from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function slotCapabilities() {
  return {
    'project-switcher': { state: 'provided', binding: { default: { region: 'side', order: 10 } } },
    brand: { state: 'degraded', degradation: { target: 'project-switcher', mode: 'replace' } },
    search: { state: 'provided', binding: { default: { region: 'header', order: 30 } } },
    notifications: { state: 'unsupported' },
    help: { state: 'degraded', degradation: { target: 'user-menu', mode: 'inline' } },
    settings: { state: 'degraded', degradation: { target: 'user-menu', mode: 'inline' } },
    'user-menu': { state: 'provided', binding: { default: { region: 'side', order: 100 } } },
    overlay: { state: 'provided', binding: { default: { region: 'overlay', order: 10 } } },
    'primary-nav': {
      state: 'provided',
      binding: {
        default: { region: 'side', order: 20 },
        mobile: { region: 'drawer', order: 10 },
      },
    },
    'secondary-nav': { state: 'provided', binding: { default: { region: 'side', order: 30 } } },
    topbar: { state: 'provided', binding: { default: { region: 'header', order: 10 } } },
    tabs: { state: 'provided', binding: { default: { region: 'tabstrip', order: 10 } } },
    'page-header': { state: 'provided', binding: { default: { region: 'content', order: 10 } } },
    main: { state: 'provided', binding: { default: { region: 'content', order: 20 } } },
    'detail-panel': { state: 'provided', binding: { default: { region: 'overlay', order: 20 } } },
    footer: { state: 'provided', binding: { default: { region: 'bottom', order: 10 } } },
  };
}

function featureCapabilities() {
  return Object.fromEntries(SHELL_FEATURES.map((id) => [
    id,
    { state: BASELINE_FEATURES.includes(id) || id === 'rail-collapse' || id === 'drawer' || id === 'tabs' || id === 'project-switcher' || id === 'right-overlay' || id === 'bottom-status' || id === 'keyboard-shortcuts'
      ? 'provided' : 'unsupported' },
  ]));
}

function withAnchors(slots: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(slots).map(([id, cap]) => {
    if (typeof cap !== 'object' || cap === null || Array.isArray(cap)) return [id, cap];
    const record = cap as Record<string, unknown>;
    if (record.state !== 'provided' || typeof record.binding !== 'object' || record.binding === null) return [id, cap];
    const binding = record.binding as Record<string, unknown>;
    if (typeof binding.default !== 'object' || binding.default === null) return [id, cap];
    return [id, { ...record, binding: { ...binding, default: { ...(binding.default as Record<string, unknown>), anchor: id } } }];
  }));
}

function validLayout(): ShellLayoutDeclaration {
  return {
    schema: SHELL_SLOTS_SCHEMA_ID,
    layout: 'console-fixture',
    version: '0.1.0',
    title: '测试五区布局',
    adapter: 'native',
    layouts: ['standard'],
    defaultLayout: 'standard',
    regions: [
      { id: 'side', label: '侧边分区', axis: 'column' },
      { id: 'header', label: '顶栏带', axis: 'row', sticky: 'top' },
      { id: 'tabstrip', label: '标签带', axis: 'row', sticky: 'top' },
      { id: 'content', label: '内容区', axis: 'row', scroll: 'region' },
      { id: 'bottom', label: '底栏带', axis: 'row', sticky: 'bottom' },
      { id: 'overlay', label: '浮层区', axis: 'row' },
      { id: 'drawer', label: '抽屉区', axis: 'column' },
    ],
    slots: withAnchors(slotCapabilities()) as unknown as ShellLayoutDeclaration['slots'],
    features: featureCapabilities() as unknown as ShellLayoutDeclaration['features'],
  };
}

function topnavLayout(): ShellLayoutDeclaration {
  const base = validLayout();
  return {
    ...base,
    layout: 'topnav',
    title: '顶栏 + 内容区布局',
    regions: [
      { id: 'header', label: '顶栏带', axis: 'row', sticky: 'top' },
      { id: 'content', label: '内容区', axis: 'row', scroll: 'region' },
      { id: 'overlay', label: '浮层区', axis: 'row' },
    ],
    slots: withAnchors({
      ...base.slots,
      'project-switcher': { state: 'provided', binding: { default: { region: 'header', order: 10 } } },
      'user-menu': { state: 'provided', binding: { default: { region: 'header', order: 90 } } },
      'primary-nav': { state: 'provided', binding: { default: { region: 'header', order: 20 } } },
      topbar: { state: 'provided', binding: { default: { region: 'header', order: 30 } } },
      tabs: { state: 'unsupported' },
      'secondary-nav': { state: 'degraded', degradation: { target: 'primary-nav', mode: 'inline' } },
      'page-header': { state: 'provided', binding: { default: { region: 'content', order: 10 } } },
      main: { state: 'provided', binding: { default: { region: 'content', order: 20 } } },
      'detail-panel': { state: 'unsupported' },
      footer: { state: 'unsupported' },
      overlay: { state: 'provided', binding: { default: { region: 'overlay', order: 10 } } },
    }) as unknown as ShellLayoutDeclaration['slots'],
  };
}

describe('shell-slots 标准词典', () => {
  it('固定 16 个语义槽位，3 个分组与平台底线槽位不随布局改变', () => {
    assert.equal(SHELL_SLOT_IDS.length, 16);
    assert.deepEqual([...SHELL_SLOT_GROUPS], ['global', 'navigation', 'content']);
    assert.deepEqual(SHELL_SLOT_DEFINITIONS.map((item) => item.id), [...SHELL_SLOT_IDS]);
    assert.deepEqual([...BASELINE_SLOTS], ['project-switcher', 'brand', 'user-menu', 'overlay', 'primary-nav', 'topbar', 'page-header', 'main']);
    assert.equal(shellSlotDefinition('primary-nav').group, 'navigation');
    assert.equal(shellSlotDefinition('primary-nav').label, '主导航');
    assert.equal(SHELL_FEATURES.length, 12);
    assert.deepEqual([...BASELINE_FEATURES], ['theme-toggle', 'motion-reduce', 'settings-center']);
  });

  it('Schema 文件声明与运行时契约 ID 一致', () => {
    const schema = JSON.parse(fs.readFileSync(path.join(HERE, '../schemas/shell-slots.schema.json'), 'utf8')) as { $id: string; properties: { schema: { const: string } } };
    assert.equal(schema.properties.schema.const, SHELL_SLOTS_SCHEMA_ID);
    assert.equal(schema.$id, 'https://kaiwu.dev/schemas/shell-slots.schema.json');
  });
});

describe('槽位 DOM 锚点契约', () => {
  it('锚点属性与选择器由契约统一生成，展示层不手写映射', () => {
    assert.equal(SHELL_SLOT_ANCHOR_ATTRIBUTE, 'data-kw-slot');
    assert.equal(slotAnchorSelector('primary-nav'), '[data-kw-slot~="primary-nav"]');
  });

  it('provided 槽位缺 anchor 或 anchor 非法时点名槽位拒绝', () => {
    const layout = validLayout() as unknown as Record<string, unknown>;
    const slots = layout.slots as Record<string, Record<string, unknown>>;
    const mainDefault = (slots['main']?.binding as Record<string, Record<string, unknown>>).default!;
    const missing = { ...slots, main: { ...slots['main'], binding: { default: { region: mainDefault.region, order: mainDefault.order } } } };
    const bad = validateShellLayout({ ...layout, slots: missing });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((error) => error.includes('slots.main') && error.includes('anchor')));
    const illegal = { ...slots, main: { ...slots['main'], binding: { default: { ...mainDefault, anchor: 'bad anchor!' } } } };
    const bad2 = validateShellLayout({ ...layout, slots: illegal });
    assert.equal(bad2.ok, false);
    assert.ok(bad2.errors.some((error) => error.includes('slots.main.binding.default.anchor')));
  });
});

describe('layout 声明校验', () => {
  it('合法布局通过校验，slot 词典固定且不混入物理区域名', () => {
    const result = validateShellLayout(validLayout());
    assert.deepEqual(result, { ok: true, errors: [] });
    const raw = { ...validLayout(), slots: { ...validLayout().slots, rail: { state: 'provided', binding: { default: { region: 'side' } } } } } as unknown;
    const bad = validateShellLayout(raw);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((error) => error.includes('未知槽位：rail')));
  });

  it('拒绝缺槽位、缺能力、未知能力、非法区域与非法绑定字段', () => {
    const layout = validLayout() as unknown as Record<string, unknown>;
    const slots = { ...(layout.slots as Record<string, unknown>) };
    delete slots['detail-panel'];
    const missing = validateShellLayout({ ...layout, slots });
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((error) => error.includes('缺少标准槽位：detail-panel')));

    const features = { ...(layout.features as Record<string, unknown>) };
    features['unknown-feature'] = { state: 'provided' };
    delete features['dock-bar'];
    const missingFeature = validateShellLayout({ ...layout, features });
    assert.equal(missingFeature.ok, false);
    assert.ok(missingFeature.errors.some((error) => error.includes('未知能力：unknown-feature')));
    assert.ok(missingFeature.errors.some((error) => error.includes('缺少固定壳能力：dock-bar')));

    const badRegion = structuredClone(validLayout());
    (badRegion.slots.main.binding as { default: { region: string } }).default.region = 'nowhere';
    const badRegionResult = validateShellLayout(badRegion);
    assert.equal(badRegionResult.ok, false);
    assert.ok(badRegionResult.errors.some((error) => error.includes('已声明的物理区域')));

    const badOrder = structuredClone(validLayout());
    (badOrder.slots.main.binding as { default: { order?: number } }).default.order = 0;
    const badOrderResult = validateShellLayout(badOrder);
    assert.equal(badOrderResult.ok, false);
    assert.ok(badOrderResult.errors.some((error) => error.includes('order 必须是正整数')));
  });

  it('provided 必须有 binding，degraded 不得自带 binding，unsupported 不得声明 binding', () => {
    const providedNoBinding = structuredClone(validLayout());
    delete providedNoBinding.slots.topbar.binding;
    const noBinding = validateShellLayout(providedNoBinding);
    assert.equal(noBinding.ok, false);
    assert.ok(noBinding.errors.some((error) => error.includes('state=provided 必须声明 binding')));

    const degradedWithBinding = structuredClone(validLayout());
    degradedWithBinding.slots.brand.binding = { default: { region: 'side' } };
    const degraded = validateShellLayout(degradedWithBinding);
    assert.equal(degraded.ok, false);
    assert.ok(degraded.errors.some((error) => error.includes('state=degraded 不得自行声明 binding')));

    const unsupportedWithBinding = structuredClone(validLayout());
    unsupportedWithBinding.slots.notifications.binding = { default: { region: 'header' } };
    const unsupported = validateShellLayout(unsupportedWithBinding);
    assert.equal(unsupported.ok, false);
    assert.ok(unsupported.errors.some((error) => error.includes('state=unsupported 不得声明 binding')));
  });

  it('降级必须显式指向最终 provided 目标，断链、循环与底线 unsupported 都失败', () => {
    const broken = structuredClone(validLayout());
    (broken.slots as Record<string, unknown>).brand = { state: 'degraded', degradation: { target: 'notifications', mode: 'replace' } };
    const brokenResult = validateShellLayout(broken);
    assert.equal(brokenResult.ok, false);
    assert.ok(brokenResult.errors.some((error) => error.includes('slots.brand')));

    const cycle = structuredClone(validLayout());
    (cycle.slots as Record<string, unknown>).brand = { state: 'degraded', degradation: { target: 'notifications', mode: 'replace' } };
    (cycle.slots.notifications as { state: string; degradation?: unknown }).state = 'degraded';
    (cycle.slots.notifications as { degradation?: unknown }).degradation = { target: 'brand', mode: 'replace' };
    const cycleResult = validateShellLayout(cycle);
    assert.equal(cycleResult.ok, false);
    assert.ok(cycleResult.errors.some((error) => error.includes('未解析到 provided 目标')));

    const baseline = structuredClone(validLayout());
    (baseline.slots as Record<string, unknown>).main = { state: 'unsupported' };
    const baselineResult = validateShellLayout(baseline);
    assert.equal(baselineResult.ok, false);
    assert.ok(baselineResult.errors.some((error) => error.includes('平台底线槽位未解析到 provided 目标') || error.includes('slots.main 必须是 provided')));

    const baselineFeature = structuredClone(validLayout());
    (baselineFeature.features as Record<string, { state: string }>)['settings-center'] = { state: 'unsupported' };
    const featureResult = validateShellLayout(baselineFeature);
    assert.equal(featureResult.ok, false);
    assert.ok(featureResult.errors.some((error) => error.includes('平台底线能力未解析到 provided 目标')));
  });
});

describe('槽位解析与区域绑定', () => {
  it('同一 primary-nav 在五区布局落侧栏，在顶栏布局落 header 菜单条，窄屏落抽屉', () => {
    const consoleLayout = validLayout();
    assert.deepEqual(placementFor(consoleLayout, 'primary-nav', 'desktop'), { region: 'side', order: 20, anchor: 'primary-nav' });
    assert.deepEqual(placementFor(consoleLayout, 'primary-nav', 'mobile'), { region: 'drawer', order: 10 });

    const topnav = topnavLayout();
    assert.deepEqual(placementFor(topnav, 'primary-nav', 'desktop'), { region: 'header', order: 20, anchor: 'primary-nav' });
    assert.equal(placementFor(topnav, 'tabs'), null);
  });

  it('brand 显式降级复用 project-switcher 的绑定，解析链完整', () => {
    const layout = validLayout();
    const resolved = resolveShellSlot(layout, 'brand');
    assert.equal(resolved.resolvedSlot, 'project-switcher');
    assert.deepEqual([...resolved.chain], ['brand', 'project-switcher']);
    assert.deepEqual(placementFor(layout, 'brand', 'desktop'), placementFor(layout, 'project-switcher', 'desktop'));
    assert.equal(resolveShellSlot(layout, 'notifications').resolvedSlot, null);
  });

  it('slotsInRegion 按 order 返回区域内实际承接的槽位', () => {
    const layout = validLayout();
    assert.deepEqual(slotsInRegion(layout, 'content').map((entry) => entry.slot), ['page-header', 'main']);
    assert.deepEqual(slotsInRegion(layout, 'overlay').map((entry) => entry.slot), ['overlay', 'detail-panel']);
    assert.deepEqual(slotsInRegion(layout, 'side').map((entry) => entry.slot), ['project-switcher', 'primary-nav', 'secondary-nav', 'user-menu']);
    assert.deepEqual(slotsInRegion(layout, 'drawer', 'mobile').map((entry) => entry.slot), ['primary-nav']);
    assert.deepEqual(slotsInRegion(topnavLayout(), 'header').map((entry) => entry.slot), ['project-switcher', 'primary-nav', 'search', 'topbar', 'user-menu']);
  });
});

describe('切布局预检', () => {
  it('页面只声明语义槽位：五区与顶栏布局都能满足基础页面，且降级给出显式警告', () => {
    const profile = {
      id: 'project-a',
      layout: 'console-fixture',
      pages: [{ id: 'dashboard', requires: ['primary-nav', 'topbar', 'page-header', 'main', 'brand'] as const }],
    };
    const consoleResult = preflightShellSwitch(validLayout(), profile);
    assert.equal(consoleResult.ok, true);
    assert.equal(consoleResult.diagnostics.length, 0);
    assert.equal(consoleResult.warnings.length, 1);
    assert.equal(consoleResult.warnings[0]?.code, 'degraded-slot');
    assert.equal(consoleResult.warnings[0]?.target, 'project-switcher');

    const topnavResult = preflightShellSwitch(topnavLayout(), profile);
    assert.equal(topnavResult.ok, true);
    assert.equal(topnavResult.diagnostics.length, 0);
  });

  it('缺的是可选增强时给降级警告，不阻断页面', () => {
    const profile = {
      id: 'project-b',
      layout: 'console-fixture',
      pages: [{ id: 'workspace', requires: ['primary-nav', 'main', 'tabs', 'detail-panel'] as const, requiresFeatures: ['theme-toggle', 'dock-bar'] }],
    };
    const result = preflightShellSwitch(topnavLayout(), profile);
    assert.equal(result.ok, true, 'tabs / detail-panel / dock-bar 在词典里都是可选增强，缺了不算缺');
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(
      result.warnings.map((item) => item.code).sort(),
      ['degradable-feature', 'degradable-slot', 'degradable-slot'],
    );
    assert.deepEqual(result.warnings.map((item) => item.item).sort(), ['detail-panel', 'dock-bar', 'tabs']);
    assert.ok(result.warnings.every((item) => item.pageId === 'workspace'));
  });

  it('底线槽位在声明里缺位就是布局不合法，预检不会放行', () => {
    const layout = topnavLayout();
    const profile = {
      id: 'project-c',
      layout: 'console-fixture',
      pages: [{ id: 'workspace', requires: ['primary-nav', 'user-menu', 'main'] as const, requiresFeatures: ['theme-toggle'] }],
    };
    const broken = {
      ...layout,
      slots: { ...layout.slots, 'user-menu': { state: 'unsupported' as const } },
    };
    const declaration = validateShellLayout(broken);
    assert.equal(declaration.ok, false);
    assert.match(declaration.errors.join('；'), /user-menu/);
    assert.equal(preflightShellSwitch(broken, profile).ok, false);
  });

  it('未知槽位、未知能力、重复页面、空页面与无效布局都返回稳定诊断', () => {
    const unknown = preflightShellSwitch(validLayout(), {
      id: 'p',
      layout: 'console-fixture',
      pages: [{ id: 'a', requires: ['sidebar' as unknown as 'main'], requiresFeatures: ['magic'] }],
    });
    assert.equal(unknown.ok, false);
    assert.deepEqual(unknown.diagnostics.map((item) => item.code), ['unknown-slot', 'unknown-feature']);

    const duplicate = preflightShellSwitch(validLayout(), { layout: 'old', pages: [{ id: 'a' }, { id: 'a' }] });
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.diagnostics[0]?.code, 'invalid-profile');

    const empty = preflightShellSwitch(validLayout(), { layout: 'old', pages: [] });
    assert.equal(empty.ok, false);
    assert.equal(empty.diagnostics[0]?.code, 'invalid-profile');

    const invalid = preflightShellSwitch({ ...validLayout(), schema: 'bad' as never }, { layout: 'old', pages: [{ id: 'a' }] });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.diagnostics[0]?.code, 'invalid-profile');
  });
});

describe('槽位形态由「方向 + 尺寸」判定', () => {
  it('侧栏宽度决定导航形态：宽高是布局算法给的，不是视口', () => {
    assert.equal(presentationFor('primary-nav', 'column', { width: 232, height: 800 }).presentation, 'nav-tree', '232px 是标准侧栏实宽，放得下完整树');
    assert.equal(presentationFor('primary-nav', 'column', { width: 200, height: 800 }).presentation, 'nav-tree');
    assert.equal(presentationFor('primary-nav', 'column', { width: 144, height: 800 }).presentation, 'nav-rail', '144px 放不下完整树，落成图标轨');
    const tiny = presentationFor('primary-nav', 'column', { width: 40, height: 800 });
    assert.equal(tiny.presentation, 'nav-entry', '连图标轨都不够时收成入口，不静默消失');
    assert.equal(tiny.mount, 'trigger');
  });

  it('方向不对的形态不参与竞争：横带上的导航不会挑到竖树，宽不够才落图标行', () => {
    assert.equal(presentationFor('primary-nav', 'row', { width: 1440, height: 48 }).presentation, 'nav-bar');
    assert.equal(presentationFor('primary-nav', 'row', { width: 320, height: 56 }).presentation, 'nav-bar-icons', '320px 放不下横排文字导航');
  });

  it('高不够时改由承载位承载，而不是把内容硬塞进去', () => {
    const tall = presentationFor('primary-nav', 'row', { width: 1440, height: 48 });
    assert.equal(tall.presentation, 'nav-bar');
    assert.equal(tall.mount, 'inline');
    const short = presentationFor('primary-nav', 'row', { width: 1440, height: 24 });
    assert.equal(short.presentation, 'nav-entry', '24px 高的带放不下 32px 的横排导航');
    assert.equal(short.mount, 'trigger');
  });

  it('surfaceMin 只认正整数宽高：0、负数、小数、NaN、无穷、字符串与多余字段都拒绝', () => {
    const illegal: readonly unknown[] = [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '320',
      { width: 320, height: 240, depth: 12 },
    ];
    for (const value of illegal) {
      assert.throws(
        () => surfaceRequirementOf('search-icon', value),
        /surfaceMin/,
        `surfaceMin 接受了非法值 ${String(value)}：它不是可执行的最低可用空间契约`,
      );
    }
    assert.throws(() => surfaceRequirementOf('search-icon', { width: 0, height: 240 }), /surfaceMin\.width/);
    assert.throws(() => surfaceRequirementOf('search-icon', { height: 240 }), /surfaceMin\.width/);
    // 合法输入被冻结成不可变对象，调用方拿不到可改的引用。
    const requirement = surfaceRequirementOf('search-icon', { width: 280, height: 240 });
    assert.deepEqual(requirement, { width: 280, height: 240 });
    assert.ok(Object.isFrozen(requirement));
  });

  it('只有入口形态能声明 surfaceMin：就地展开没有承载位，声明即抛错', () => {
    const inline = presentationById('nav-tree');
    assert.ok(inline !== undefined);
    assert.equal(inline!.mount, 'inline');
    assert.throws(() => withSurfaceMinimum(inline!, { width: 280, height: 240 }), /不是入口形态/);

    const trigger = presentationById('search-icon');
    assert.equal(trigger!.mount, 'trigger');
    const withMin = withSurfaceMinimum(trigger!, { width: 280, height: 240 });
    assert.deepEqual(withMin.surfaceMin, { width: 280, height: 240 });
    // 原声明不被改写：形态表是冻结的单一事实源。
    assert.equal(trigger!.surfaceMin, undefined);
  });

  it('surfaceMin 缺省不等于违约：入口形态没量过就如实留空，交给运行时确认', () => {
    const unmeasured = presentationById('account-avatar');
    assert.equal(unmeasured!.mount, 'trigger');
    assert.equal(unmeasured!.surfaceMin, undefined, '没量过的形态不许编一个下限');
  });

  it('主内容区是平台的硬约束：必须 provided、跨断点同一个区、自己滚且不钉边', () => {
    const missing = structuredClone(validLayout());
    (missing.slots as Record<string, unknown>).main = { state: 'unsupported' };
    assert.ok(validateShellLayout(missing).errors.some((error) => error.includes('slots.main 必须是 provided')));

    const splitting = structuredClone(validLayout());
    (splitting.slots.main as unknown as { binding: Record<string, unknown> }).binding = {
      default: { region: 'content' },
      mobile: { region: 'side' },
    };
    assert.ok(
      validateShellLayout(splitting).errors.some((error) => error.includes('主内容区跨断点必须是同一个')),
      '应用只认一个 main 位置，换断点漂到别的区就等于应用要跟着改',
    );

    const scrolling = structuredClone(validLayout());
    (scrolling.regions as unknown as Array<Record<string, unknown>>).find((region) => region.id === 'content')!.scroll = 'page';
    assert.ok(validateShellLayout(scrolling).errors.some((error) => error.includes('必须声明 scroll=region')));
  });
});

describe('容器几何类别与标准插入单元', () => {
  it('阈值 T=1.5：恰好在阈值上算横带/竖条，中间带判不出形状', () => {
    assert.equal(SHELL_GEOMETRY_RATIO_T, 1.5);
    assert.equal(containerGeometryOf({ width: 300, height: 200 }), 'horizontal');
    assert.equal(containerGeometryOf({ width: 200, height: 300 }), 'vertical');
    assert.equal(containerGeometryOf({ width: 240, height: 160 }), 'horizontal', '1.5 是闭区间上界');
    assert.equal(containerGeometryOf({ width: 160, height: 240 }), 'vertical', '1/1.5 也是闭区间');
    assert.equal(containerGeometryOf({ width: 300, height: 240 }), 'square', '1.25 既不是横带也不是竖条');
    assert.equal(containerGeometryOf({ width: 0, height: 0 }), 'square', '没有面积就没有形状');
  });

  it('声明走向与形状一一对应：row 横带、column 竖条', () => {
    assert.deepEqual({ ...SHELL_AXIS_GEOMETRY }, { row: 'horizontal', column: 'vertical' });
  });

  it('标准插入单元是 24：全仓最矮的容器实测 22，抬到 24 才有余量摆一个入口', () => {
    assert.equal(SHELL_INSERT_UNIT_PX, 24);
  });
});
