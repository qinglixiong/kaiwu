/**
 * 资产事实槽：把各类资产的平台声明换算成同一组事实位。
 *
 * 这是唯一知道"声明字段叫什么"的地方——字段改名、语义细化、新增一套外壳，只改这里的映射；
 * 区块（blocks.ts）只认事实位，页面（assets 模块）只认"资产类型 → 区块清单"，都不认声明字段名。
 */
import { SHELL_SLOT_DEFINITIONS } from '../../../public/contracts/shell-slots/src/index.ts';
import type { AssetProjection, BrandProjection, ComponentProjection, ContractProjection, ShellProjection, SlotProjection, ThemeProjection } from '../model/projection.ts';
import { phrase } from '../model/glossary.ts';
import { linksHref, routePath, type RouteLinks } from '../../links.ts';
import type { CatalogHref } from './catalog-href.ts';

/** 默认链接出口：单独换算事实时回落到资产目录路由，页面渲染时注入真实出口。 */
const DEFAULT_CATALOG_HREF: CatalogHref = (params) => linksHref({ base: routePath('assets.catalog'), states: {} } satisfies RouteLinks, params);
import type {
  ChainFact, ComponentFacts, ContractFacts, DistributionFact, FactBadge, FactCell, PlacementFact, PlacementStep, ShellFacts,
  SketchRegion, SlotCardFacts, SlotFacts, ThemeFacts, UsageFact,
} from './fact-types.ts';

/** 事实单元格构造器：等宽代码值、同行片段、多行堆叠。 */
const code = (value: string): FactCell => ({ code: value });
const parts = (...items: FactCell[]): FactCell => ({ parts: items });
const lines = (...items: FactCell[]): FactCell => ({ lines: items });
const joined = (items: readonly FactCell[]): FactCell => parts(...items.flatMap((item, index) => (index === 0 ? [item] : [' · ', item])));

const BREAKPOINT_ORDER = ['default', 'desktop', 'tablet', 'mobile'] as const;

function breakpointLabel(breakpoints: readonly string[]): string {
  const order = (value: string): number => {
    const index = (BREAKPOINT_ORDER as readonly string[]).indexOf(value);
    return index < 0 ? BREAKPOINT_ORDER.length : index;
  };
  const sorted = [...breakpoints].sort((a, b) => order(a) - order(b));
  const named = sorted.filter((value) => value !== 'default');
  // default 在实际渲染里覆盖桌面与平板，手机等显式断点会单独列出一组。
  const labels = sorted.includes('default') && !named.some((value) => value === 'desktop' || value === 'tablet')
    ? ['桌面', '平板', ...named.map((value) => phrase('breakpoint', value))]
    : named.map((value) => phrase('breakpoint', value));
  const unique = [...new Set(labels)];
  return unique.length === 0 ? phrase('breakpoint', 'default') : unique.join(' · ');
}

function regionLabelOf(shell: ShellProjection | undefined, regionId: string): string {
  const hit = shell?.regions.find((region) => region.id === regionId);
  return hit ? hit.label : regionId;
}

/** 某个落点里，各区域实际承载了哪些槽位（按外壳声明的顺位排，聚焦当前槽位）。
 *  浮层区只在这次落点真的有占用时才出现——它不像行区那样常驻。 */
function sketchRegionsFor(
  shell: ShellProjection | undefined,
  breakpoints: readonly string[],
  focusSlotId?: string,
): SketchRegion[] {
  if (!shell || shell.regions.length === 0) return [];
  const points = breakpoints.length > 0 ? breakpoints : ['default'];
  const occupants = new Map<string, Array<{ label: string; order: number; seq: number; focus: boolean }>>();
  for (const slot of shell.slots) {
    const bindings = (slot.resolvedBindings ?? slot.bindings).filter((binding) => points.includes(binding.breakpoint));
    for (const binding of bindings) {
      const list = occupants.get(binding.region) ?? [];
      const label = slotLabelOf(slot.slot);
      const hit = list.find((item) => item.label === label);
      const focus = focusSlotId !== undefined && slot.slot === focusSlotId;
      if (hit) {
        hit.focus = hit.focus || focus;
      } else {
        list.push({ label, order: binding.order ?? Number.MAX_SAFE_INTEGER, seq: list.length, focus });
      }
      occupants.set(binding.region, list);
    }
  }
  return shell.regions.map((region) => {
    const items = [...(occupants.get(region.id) ?? [])].sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
    return {
      id: region.id,
      label: region.label,
      axis: (region.axis === 'column' ? 'column' : 'row') as 'column' | 'row',
      edge: (region.sticky ?? (region.axis === 'column' ? 'left' : 'none')) as 'top' | 'bottom' | 'left' | 'none',
      occupants: items.map((item) => ({ label: item.label, focus: item.focus })),
      present: true,
    };
  });
}

function orderRank(shell: ShellProjection | undefined, regionId: string, order: number | undefined, slotId: string): string {
  if (order === undefined || !shell) return '';
  const inRegion = shell.slots
    .flatMap((slot) => slot.bindings.map((binding) => ({ slot: slot.slot, order: binding.order, region: binding.region })))
    .filter((item) => item.region === regionId && item.order !== undefined)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const index = inRegion.findIndex((item) => item.slot === slotId && item.order === order);
  return index < 0 ? '' : `，第 ${index + 1} 位`;
}

function placementSteps(
  layout: SlotProjection['layouts'][number],
  shell: ShellProjection | undefined,
  slotLabel: string,
  slotId: string,
): PlacementStep[] {
  const bindings = layout.resolvedBindings ?? layout.bindings;
  // 形态不进声明：同一组只看「落在哪个区、第几位」，形态由运行时按区宽高定。
  const groups = new Map<string, { region: string; order?: number; breakpoints: string[] }>();
  for (const binding of bindings) {
    const key = `${binding.region}|${binding.order ?? ''}`;
    const group = groups.get(key) ?? { region: binding.region, ...(binding.order === undefined ? {} : { order: binding.order }), breakpoints: [] };
    group.breakpoints.push(binding.breakpoint);
    groups.set(key, group);
  }
  const steps: PlacementStep[] = [];
  for (const group of groups.values()) {
    const regionLabel = regionLabelOf(shell, group.region);
    const rank = orderRank(shell, group.region, group.order, layout.degradedTo ?? '');
    const line = `${breakpointLabel(group.breakpoints)}：落在「${regionLabel}」${rank}`;
    steps.push({
      breakpoints: [...group.breakpoints].sort(),
      breakpointLabel: breakpointLabel(group.breakpoints),
      regionId: group.region,
      regionLabel,
      ...(group.order === undefined ? {} : { order: group.order }),
      humanLine: line,
      caption: `${breakpointLabel(group.breakpoints)} · ${regionLabel}${rank}`,
      regions: sketchRegionsFor(shell, group.breakpoints, slotId),
      ...(layout.degradedTo === undefined ? {} : { carrierNote: `由「${slotLabelOf(layout.degradedTo)}」这个位置承载` }),
    });
  }
  return steps;
}

/** 槽位人话名只在契约里维护一份，这里查表。 */
const SLOT_LABELS: ReadonlyMap<string, string> = new Map(SHELL_SLOT_DEFINITIONS.map((definition) => [definition.id, definition.label]));
function slotLabelOf(id: string): string {
  return SLOT_LABELS.get(id) ?? id;
}

function distributionOf(projection: AssetProjection, slot: SlotProjection): DistributionFact {
  const slices = [
    { state: 'provided', label: '提供', carriers: [] as string[], carrierIds: [] as string[] },
    { state: 'degraded', label: '合并降级', carriers: [] as string[], carrierIds: [] as string[] },
    { state: 'unsupported', label: '不支持', carriers: [] as string[], carrierIds: [] as string[] },
  ];
  for (const layout of slot.layouts) {
    const slice = slices.find((item) => item.state === layout.state) ?? slices[2]!;
    slice.carriers.push(layout.title);
    slice.carrierIds.push(layout.layout);
  }
  const total = slot.layouts.length;
  const provided = slices[0]!.carriers;
  const degraded = slices[1]!.carriers;
  const unsupported = slices[2]!.carriers;
  const parts = [`${total} 套外壳里`];
  if (provided.length > 0) parts.push(`${provided.length} 套提供`);
  if (degraded.length > 0) parts.push(`${degraded.length} 套合并到别的入口`);
  if (unsupported.length > 0) parts.push(`${unsupported.length} 套不支持`);
  return {
    total,
    sentence: total === 0 ? '当前没有外壳声明这个槽位。' : `${parts.join('，')}。`,
    slices: slices.map((slice) => ({ state: slice.state, label: slice.label, count: slice.carriers.length, carriers: slice.carriers, carrierIds: slice.carrierIds })),
  };
}

function usageOf(projection: AssetProjection, slotId: string, baseline: boolean): UsageFact {
  const items: Array<{ label: string; note?: string }> = [];
  if (baseline) items.push({ label: '应用全局外壳', note: '平台底线：每套外壳都要有它或显式降级到另一个位置' });
  for (const page of projection.pageRequirements) {
    if (!page.requires.includes(slotId)) continue;
    // 平台底线已经单独列出，不再重复一遍"应用全局外壳"这个页面。
    if (page.id === 'app-shell') continue;
    items.push(page.id === page.title ? { label: page.title } : { label: page.title, note: page.id });
  }
  return { heading: '谁在用它', items, emptyNote: '目前只有平台底线要求它，还没有业务页面声明使用。' };
}

function chainsOf(projection: AssetProjection, slot: SlotProjection): ChainFact[] {
  return slot.layouts
    .filter((layout) => layout.degradedTo !== undefined)
    .map((layout) => ({
      label: layout.title,
      from: slot.label,
      to: slotLabelOf(layout.degradedTo!),
      modeLabel: phrase('degradationMode', layout.degradedMode ?? 'replace'),
      humanLine: `${layout.title}里两者合并为一个入口，用户看到的还是「${slotLabelOf(layout.degradedTo!)}」。`,
    }));
}

function gapsOf(projection: AssetProjection, slot: SlotProjection): string[] {
  const gaps: string[] = [];
  if (!slot.description) gaps.push('契约里没有写这个槽位承载什么内容。');
  if (slot.layouts.length === 0) gaps.push('还没有任何外壳声明这个槽位的落点。');
  const unsupported = slot.layouts.filter((layout) => layout.state === 'unsupported');
  if (unsupported.length > 0) gaps.push(`${unsupported.map((layout) => layout.title).join('、')} 不提供它，切到这些外壳时这个位置不存在。`);
  if (!projection.pageRequirements.some((page) => page.requires.includes(slot.id))) gaps.push('还没有业务页面声明自己需要它，使用方清单暂时只有平台底线。');
  return gaps;
}

function badgesForSlot(slot: SlotProjection): FactBadge[] {
  return [
    { label: phrase('group', slot.group), tone: 'neutral' },
    { label: slot.baseline ? '每个应用都必须有' : '可选增强', tone: slot.baseline ? 'brand' : 'neutral' },
  ];
}

export function slotFacts(projection: AssetProjection, slot: SlotProjection, brand?: BrandProjection): SlotFacts {
  const placements: PlacementFact[] = slot.layouts.map((layout) => {
    const shell = projection.shells.find((item) => item.id === layout.layout);
    return {
      carrierId: layout.layout,
      carrierTitle: layout.title,
      state: layout.state,
      stateLabel: phrase('state', layout.state),
      steps: placementSteps(layout, shell, slot.label, slot.id),
      ...(layout.degradedTo === undefined ? {} : { note: `这套外壳没有把它放在固定位置，而是合并进「${slotLabelOf(layout.degradedTo)}」。` }),
    };
  });
  const isBrand = slot.id === 'brand' && brand !== undefined;
  return {
    kind: 'slot',
    id: slot.id,
    identity: {
      eyebrow: isBrand ? `品牌标识 · ${slot.id}` : `槽位 · ${slot.id}`,
      title: isBrand ? brand.fullName : slot.label,
      oneLine: slot.description,
      badges: badgesForSlot(slot),
      ...(isBrand && brand.markSvg ? { markSvg: brand.markSvg } : {}),
      identifier: slot.id,
    },
    distribution: distributionOf(projection, slot),
    placements,
    chains: chainsOf(projection, slot),
    usage: usageOf(projection, slot.id, slot.baseline),
    provenance: {
      source: 'platform/public/contracts/shell-slots/src/index.ts 与各外壳 appearance/capabilities.json',
      rows: [
        { label: '槽位标识', value: code(slot.id) },
        { label: '分组', value: parts(phrase('group', slot.group), '（', code(slot.group), '）') },
        { label: '级别', value: slot.baseline ? '平台底线：每套外壳必须提供，或显式降级到最终提供它的位置' : '可选增强：外壳可以不提供' },
        {
          label: '外壳绑定',
          value: lines(...slot.layouts.map((layout) => {
            const bindings = layout.resolvedBindings ?? layout.bindings;
            const detail = bindings.map((binding) => `${binding.breakpoint}:${binding.region}/${binding.presentation}${binding.order === undefined ? '' : `#${binding.order}`}`).join('；');
            const row: FactCell[] = [code(layout.layout), ` · ${phrase('state', layout.state)}`];
            if (layout.degradedTo) {
              row.push(' → ', code(layout.degradedTo));
              if (layout.degradedMode) row.push(`（${phrase('degradationMode', layout.degradedMode)}）`);
            }
            row.push(` · ${detail || '—'}`);
            return parts(...row);
          })),
        },
        ...(isBrand ? [
          { label: '品牌名称', value: `${brand.name} / ${brand.internationalName} / ${brand.fullName}` },
          { label: '品牌标识', value: parts(code(brand.markIconId), ...(brand.markDescription ? [` · ${brand.markDescription}`] : [])) },
          { label: '品牌声明', value: code(brand.source) },
        ] : []),
      ],
    },
    gaps: gapsOf(projection, slot),
  };
}

export function slotCardFacts(projection: AssetProjection, slot: SlotProjection, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): SlotCardFacts {
  const facts = slotFacts(projection, slot);
  return {
    kind: 'slot-card',
    id: facts.id,
    identity: { ...facts.identity, eyebrow: '槽位', href: catalogHref({ slot: slot.id }) },
    distribution: facts.distribution,
    gaps: [],
  };
}

function shellUsage(projection: AssetProjection, shell: ShellProjection): UsageFact {
  const items: Array<{ label: string; note?: string }> = [];
  for (const page of projection.pageRequirements) {
    const missing = page.requires.filter((slotId) => {
      const hit = shell.slots.find((slot) => slot.slot === slotId);
      return hit === undefined || hit.state === 'unsupported' || (hit.state === 'degraded' && hit.degradedTo === undefined);
    });
    if (missing.length > 0) items.push({ label: page.title, note: `缺：${missing.map((slotId) => slotLabelOf(slotId)).join('、')}` });
  }
  return {
    heading: '切到这套外壳时，哪些页面会缺位',
    items,
    emptyNote: '现有页面所需的位置，这套外壳都能提供（含显式降级）。',
  };
}

/** 区域划分的一句话：先列参与主排列的区域，再列叠在上面的区域。 */
function shellRegionCaption(shell: ShellProjection): string {
  const labels = shell.regions.map((region) => region.label);
  return labels.length === 0 ? '区域划分：—' : `区域划分：${labels.join(' · ')}`;
}

export function shellFacts(projection: AssetProjection, shell: ShellProjection): ShellFacts {
  const placements: PlacementFact[] = [{
    carrierId: shell.id,
    carrierTitle: shell.title,
    state: 'provided',
    stateLabel: '当前外壳',
    steps: [{
      breakpoints: [],
      breakpointLabel: '区域布局',
      regionId: '',
      regionLabel: '',
      humanLine: '',
      caption: shellRegionCaption(shell),
      regions: sketchRegionsFor(shell, []),
    }],
  }];
  // 呈现形态读默认档的求值结论：声明里那句 presentation 只是偏好，真正长什么样由求值器按区宽高定。
  const defaultLayout = shell.layouts.find((item) => item.id === shell.defaultLayout) ?? shell.layouts[0];
  const evaluatedOf = new Map((defaultLayout?.evaluated?.desktop ?? []).map((item) => [item.slot, item]));
  const rows = shell.slots.map((slot) => {
    const bindings = slot.resolvedBindings ?? slot.bindings;
    const evaluated = evaluatedOf.get(slot.slot);
    const shape = evaluated?.presentation ?? undefined;
    const items = bindings.map((binding) => {
      const presentation = shape ?? binding.presentation;
      const unhostable = evaluated?.unhostable === true && binding.region === evaluated.region ? ' · 这里放不了' : '';
      return `${phrase('breakpoint', binding.breakpoint)} · ${regionLabelOf(shell, binding.region)} / ${phrase('presentation', presentation)}${unhostable}`;
    });
    if (items.length > 0 && slot.degradedTo) {
      // 降级槽位没有自己的落点：跟着承载它的那个槽位的求值结论走，不拼一个半截字符串。
      const carrier = evaluatedOf.get(slot.degradedTo);
      const tail = carrier
        ? `${phrase('breakpoint', 'desktop')} · ${regionLabelOf(shell, carrier.region)} / ${phrase('presentation', carrier.presentation)}`
        : items[0];
      items[0] = `由「${slotLabelOf(slot.degradedTo)}」承载 · ${tail}`;
    }
    const cells: FactCell[] = [phrase('state', slot.state), items.length > 0 ? lines(...items) : '—'];
    return { label: slotLabelOf(slot.slot), cells };
  });
  return {
    kind: 'shell',
    id: shell.id,
    identity: {
      eyebrow: `应用外壳 · ${shell.id}`,
      title: shell.title,
      oneLine: shell.description,
      badges: [{ label: '应用外壳', tone: 'neutral' }, { label: `${shell.regions.length} 个区域`, tone: 'neutral' }, { label: `${shell.slots.length} 个槽位`, tone: 'neutral' }],
      identifier: shell.id,
    },
    placements,
    table: { heading: '槽位绑定一览', labelHeader: '槽位', columns: ['状态', '落点与呈现'], rows, emptyNote: '这套外壳还没有声明槽位绑定。' },
    usage: shellUsage(projection, shell),
    provenance: {
      note: '外壳声明投影 · 直接读取这套外壳的能力声明，与运行时装配同源。',
      source: 'platform/frontend/shells/*/appearance/capabilities.json',
      rows: [
        { label: '版本', value: code(shell.version) },
        { label: '物理区域', value: shell.regions.length > 0
          ? lines(...shell.regions.map((region) => parts(region.label, '（', code(region.id), ' / ', phrase('axis', region.axis), '）')))
          : '—' },
        { label: '导航承载能力', value: shell.navigation.presentation ? phrase('presentation', shell.navigation.presentation) : '未声明' },
      ],
    },
    gaps: shell.regions.length === 0 ? ['这套外壳没有声明物理区域。'] : [],
  };
}

export function componentFacts(component: ComponentProjection, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): ComponentFacts {
  const badges: FactBadge[] = [{ label: `v${component.version}`, tone: 'neutral' }];
  if (component.maturity) badges.push({ label: phrase('maturity', component.maturity), tone: 'neutral' });
  badges.push({ label: component.hasSkin ? '有独立皮肤声明' : '无独立皮肤声明', tone: 'neutral' });
  return {
    kind: 'component',
    id: component.id,
    identity: { eyebrow: `基础组件 · ${component.id}`, title: component.title, oneLine: component.interactionModel, badges, identifier: component.id },
    chips: {
      heading: '状态矩阵',
      items: component.states.map((state) => ({
        label: phrase('componentState', state.name),
        ...(state.declared ? {} : { note: '这个组件没有声明这种状态' }),
        declared: state.declared,
      })),
      emptyNote: '外观声明没有提供状态矩阵。',
    },
    ...(component.previews.length === 0 ? {} : {
      preview: {
        heading: '活样例',
        intro: '这些页面直接运行同一份组件代码：与外壳预览同一个工作台，可切明暗、切端。',
        contrast: '样例跟着代码变：改了组件，这里看到的立刻就是新的。',
        views: component.previews.map((view) => ({
          title: view.title,
          ...(view.description === undefined ? {} : { description: view.description }),
          ends: view.ends,
          href: catalogHref({ asset: component.id, view: view.id }),
        })),
      },
    }),
    dependencies: {
      heading: '尺寸、令牌与接口',
      details: true,
      groups: [
        { label: '尺寸档', items: component.sizes.map((size) => `${phrase('size', size)}（${size}）`) },
        { label: '令牌依赖', items: component.tokens },
        { label: '公开接口', items: component.publicSurface },
      ],
    },
    provenance: {
      source: `platform/frontend/components/${component.id}/manifest.json 与 appearance/appearance.json`,
      rows: [
        { label: '版本', value: code(component.version) },
        { label: '成熟度', value: component.maturity ? phrase('maturity', component.maturity) : '未声明' },
        { label: '交互模型', value: component.interactionModel ?? '未声明' },
      ],
    },
    gaps: [
      ...(component.states.length === 0 ? ['组件没有声明状态矩阵，页面上的状态差异无法核对。'] : []),
      ...component.gaps,
    ],
  };
}

/** 每组令牌各自的读数方式：一句话说明"这张卡在比什么"，不共用一条只对颜色成立的总说明。 */
const GROUP_READING_NOTES: Readonly<Record<string, string>> = Object.freeze({
  color: '左侧浅色、右侧深色；悬停或点按看变量名与两套取值。',
  'font-family': '用真实字体排「开物 Aa」，看字形是否清晰、字重是否够。',
  font: '按真实字号排「Aa」，比较相邻档位的落差。',
  leading: '同一段两行文字按真实行高排版，看行与行的距离。',
  weight: '同一句话按真实字重排版，看粗细层次。',
  space: '横条长度就是真实间距值，可据此对齐间距刻度。',
  size: '方块高度就是真实尺寸值，用来核对控件与图标的高度。',
  radius: '方块按真实圆角裁切，看转角弧度。',
  border: '线条粗细就是真实边框宽度，看分隔与描边的强度。',
  shadow: '按真实阴影投影，看层次感与扩散范围。',
  motion: '圆点按真实时长与缓动运动，看节奏快慢。',
  icon: '按真实图标尺寸或线宽绘制，看视觉重量。',
  effect: '按真实模糊或滤镜效果处理，看质感。',
  underline: '看下划线相对文字基线的距离。',
});

export function themeFacts(theme: ThemeProjection): ThemeFacts {
  const groups = theme.groups.map((group) => ({
    id: group.id,
    label: group.label,
    tokens: group.tokens,
    note: GROUP_READING_NOTES[group.id] ?? '每张卡片展示真实取值；悬停或点按看变量名与两套取值。',
    ...(group.subgroups && group.subgroups.length > 0
      ? { subgroups: group.subgroups.map((sub) => ({ id: sub.id, label: sub.label, tokens: sub.tokens })) }
      : {}),
  }));
  return {
    kind: 'theme',
    id: theme.id,
    identity: {
      eyebrow: `主题 · ${theme.id}`,
      title: theme.title,
      oneLine: '界面外观由语义令牌组成；这里按用途分组展示真实取值。',
      badges: [
        { label: theme.modes.map((mode) => mode.label).join(' / '), tone: 'brand' },
        { label: `${theme.tokens.length} 项 CSS 变量`, tone: 'neutral' },
      ],
      identifier: theme.id,
    },
    specimens: {
      groups,
      modes: theme.modes.map((mode) => mode.label),
      intro: '每张色卡左侧是浅色取值、右侧是深色取值；悬停或点按可看变量名与两套取值。',
      prompt: `使用${theme.title}${theme.modes.some((mode) => mode.label === '深色') ? '的深色模式' : ''}`,
      tabs: true,
    },
    table: {
      heading: '全部变量与浅深取值',
      labelHeader: '变量',
      columns: ['类型', '浅色', '深色'],
      rows: theme.tokens.map((token) => ({
        label: token.name,
        cells: [
          code(token.group),
          token.light !== undefined ? code(token.light) : '—',
          token.dark !== undefined ? code(token.dark) : '—',
        ] as FactCell[],
      })),
      emptyNote: '未解析到令牌声明。',
      details: true,
    },
    provenance: {
      source: 'platform/frontend/tokens/cockpit-tokens/appearance 与 platform/frontend/themes/cockpit-theme/appearance/theme.css',
      rows: [
        { label: '版本', value: code(theme.version) },
        { label: '模式', value: joined(theme.modes.map((mode) => parts(mode.label, '（', code(mode.id), '）'))) },
        { label: '切换属性', value: code(theme.selector) },
      ],
    },
    gaps: theme.tokens.length === 0 ? ['主题里没有解析到语义变量。'] : [],
  };
}

export function contractFacts(contract: ContractProjection): ContractFacts {
  const gaps: string[] = [];
  if (contract.publicSurface.length === 0) gaps.push('契约没有登记公开面。');
  return {
    kind: 'contract',
    id: contract.id,
    identity: {
      eyebrow: `契约 · ${contract.id}`,
      title: contract.id,
      oneLine: '平台公共契约：对外协议、可调用接口与依赖关系都在这里登记。',
      badges: [{ label: `v${contract.version}`, tone: 'neutral' }, { label: '公共契约', tone: 'brand' }],
      identifier: contract.id,
    },
    chips: {
      heading: '契约标识与版本',
      items: [
        { label: `版本 ${contract.version}` },
        { label: contract.schemaId ?? '未声明协议标识' },
        { label: `依赖 ${contract.dependencies.length} 项` },
      ],
    },
    usage: {
      heading: '谁依赖它',
      items: contract.dependents.map((dependent) => ({ label: dependent.id, note: dependent.kind })),
      emptyNote: '目前没有资产在 manifest 里声明依赖它——各资产按自包含源码复制，依赖关系还没进声明。',
    },
    dependencies: {
      heading: '公开面与依赖',
      details: true,
      groups: [
        { label: '对外接口与协议', items: contract.publicSurface },
        { label: '依赖的其他契约', items: contract.dependencies },
      ],
    },
    provenance: {
      source: `platform/public/contracts/${contract.id}/manifest.json`,
      rows: [
        { label: '版本', value: code(contract.version) },
        { label: '协议标识', value: contract.schemaId ? code(contract.schemaId) : '未声明' },
        { label: '依赖', value: contract.dependencies.length === 0 ? '无（自包含）' : joined(contract.dependencies.map((item) => code(item))) },
        { label: '被依赖', value: contract.dependents.length === 0 ? '未在声明里登记' : joined(contract.dependents.map((item) => code(item.id))) },
      ],
    },
    gaps,
  };
}

