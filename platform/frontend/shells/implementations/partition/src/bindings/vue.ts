/**
 * Vue 3 薄绑定：用 `defineComponent` + `h` 渲染，DOM 契约（格子 + `data-kw-region` / `data-kw-slot` 锚点）
 * 与 `bindings/react.ts` 一字不差，消费同一份外观 CSS。分区模型来自与框架无关的 `assembly.ts`，
 * 所以两套绑定之间没有各自的几何算法，只有各自的建节点方式。
 */

import { defineComponent, h, type PropType, type VNode } from 'vue';
import type { PartitionCell, PartitionShellModel, PartitionSlotEntry } from '../assembly.ts';
import { createPartitionModel } from '../assembly.ts';
import type { PartitionLayout } from '../declaration.ts';
import type { ShellBreakpoint } from '../../../../../../public/contracts/shell-slots/src/index.ts';

/** 槽位注入上下文：与 React 侧同名同义，槽位内容按区宽与走向自己换形态。 */
export interface PartitionSlotContext {
  readonly slot: PartitionSlotEntry;
  readonly regionId: string;
  readonly axis: PartitionCell['axis'];
  readonly main: boolean;
  readonly density: PartitionCell['density'];
}

/** 模型视图的 props：与 React 侧同名同义（已经算好的模型直接给，绑定不重算几何）。 */
export interface PartitionShellModelProps {
  readonly model: PartitionShellModel;
  readonly bootPending?: boolean | undefined;
  readonly minWidth?: number | undefined;
  readonly renderSlot?: (context: PartitionSlotContext) => unknown;
  readonly regionClassName?: (cell: PartitionCell) => string | undefined;
  readonly renderRegionFill?: (cell: PartitionCell) => unknown;
  readonly drawer?: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void };
}

export interface PartitionShellProps {
  readonly algorithm?: string;
  readonly layout: PartitionLayout;
  readonly breakpoint?: ShellBreakpoint;
  /** 首屏骨架标记与最小可用宽：与 React 侧同名同义，服务端渲染时用来防闪。 */
  readonly bootPending?: boolean | undefined;
  readonly minWidth?: number | undefined;
  readonly renderSlot?: (context: PartitionSlotContext) => unknown;
  readonly regionClassName?: (cell: PartitionCell) => string | undefined;
  readonly renderRegionFill?: (cell: PartitionCell) => unknown;
  /** 受控抽屉：与 React 侧同名同义。 */
  readonly drawer?: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void };
}

const el = (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): VNode =>
  h(type as never, (props ?? {}) as never, (children.filter((child) => child !== null && child !== undefined && child !== false) as never[]));

/** 几何产物是一段 CSS 声明文本；Vue 的 `style` 吃对象，在这里解析一次，不另存一份几何。 */
function styleObjectOf(css: string): Record<string, string> {
  const style: Record<string, string> = {};
  for (const declaration of css.split(';')) {
    const split = declaration.indexOf(':');
    if (split < 0) continue;
    const property = declaration.slice(0, split).trim();
    if (property === '') continue;
    const camel = property.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
    style[camel] = declaration.slice(split + 1).trim();
  }
  return style;
}

function renderModelVue(props: PartitionShellProps | PartitionShellModelProps, model: PartitionShellModel): VNode {
  const filled = props.renderSlot !== undefined;
  const controlled = (props as PartitionShellModelProps).drawer;

  const slotNode = (slot: PartitionSlotEntry, cell: PartitionCell): VNode => {
    // 与 React 绑定同一条规则：同一份求值结果决定「多大」与「长什么样」，两边都不许自己算。
    const shareStyle = { '--kw-pt-slot-width': `${slot.share.width}px`, '--kw-pt-slot-height': `${slot.share.height}px` };
    if (slot.presentation === undefined) {
      return el('span', { class: 'kw-pt-slot kw-pt-slot-unhostable', 'data-kw-slot': slot.id, 'data-kw-unhostable': '', style: shareStyle, key: slot.id }) as VNode;
    }
    const injected = props.renderSlot?.({ slot, regionId: cell.regionId, axis: cell.axis, main: cell.slots.some((item) => item.id === 'main'), density: cell.density });
    return el(
      injected === undefined ? 'span' : 'div',
      {
        class: injected === undefined ? 'kw-pt-slot' : 'kw-pt-slot kw-pt-fill',
        'data-kw-slot': slot.id,
        'data-kw-presentation': slot.presentation,
        style: shareStyle,
        key: slot.id,
      },
      injected === undefined ? slot.presentation : injected,
    ) as VNode;
  };

  const regionFillOf = (cell: PartitionCell): unknown[] => {
    if (!filled || cell.slots.length > 0 || props.renderRegionFill === undefined) return [];
    const content = props.renderRegionFill(cell);
    if (content === undefined || content === null) return [];
    return [el('div', { key: `${cell.regionId}-fill`, class: 'kw-pt-region-fill' }, content)];
  };

  const regionNode = (cell: PartitionCell, inGrid: boolean): VNode => el(
    'section',
    {
      key: cell.regionId,
      class: `kw-pt-region ${cell.className}${filled ? ' kw-pt-filled' : ''}${props.regionClassName?.(cell) ? ` ${props.regionClassName(cell)}` : ''}`,
      style: inGrid ? { gridArea: cell.regionId, ...styleObjectOf(cell.regionCss) } : { ...styleObjectOf(cell.regionCss) },
      'data-kw-region': cell.regionId,
      'data-kw-region-axis': cell.axis,
      'data-kw-region-sticky': cell.sticky,
      'data-kw-region-main': cell.slots.some((slot) => slot.id === 'main') ? '' : undefined,
      'data-kw-region-density': cell.density,
    },
    ...(filled ? [] : [el('span', { key: `${cell.regionId}-label`, class: 'kw-pt-region-label' }, cell.label)]),
    ...(['leading', 'body', 'trailing'] as const)
      .map((section) => {
        const inSection = cell.slots.filter((slot) => slot.section === section);
        if (inSection.length === 0) return null;
        return el(
          'div',
          { key: `${cell.regionId}-${section}`, class: `kw-pt-section is-${section}`, 'data-kw-section': section },
          ...inSection.map((slot) => slotNode(slot, cell)),
        );
      }),
    ...regionFillOf(cell),
  ) as VNode;

  // 抽屉：与 React 绑定同一套语义（见 `bindings/react.ts` 里那段说明）——
  // 未受控走复选框、受控走按钮 + aria-expanded，两条路给同一棵标记树。
  const drawerId = `kw-pt-drawer-${model.layoutId}`;
  const open = controlled?.open === true;
  const drawers = model.drawers.length > 0
    ? [
      ...(controlled === undefined
        ? [
          el('input', { key: '__drawer-toggle', type: 'checkbox', id: `${drawerId}-toggle`, class: 'kw-pt-drawer-toggle', 'aria-controls': drawerId, 'aria-label': '侧栏开合' }),
          el('label', { key: '__drawer-open', for: `${drawerId}-toggle`, class: 'kw-pt-drawer-open', 'data-kw-drawer-open': '', role: 'button', tabindex: 0 }, el('span', { class: 'kw-pt-drawer-bars', 'aria-hidden': 'true' })),
        ]
        : [
          el('button', {
            key: '__drawer-open',
            type: 'button',
            class: 'kw-pt-drawer-open',
            'data-kw-drawer-open': '',
            'aria-expanded': open ? 'true' : 'false',
            'aria-controls': drawerId,
            'aria-label': open ? '收起侧栏' : '展开侧栏',
            onClick: () => controlled.onOpenChange(!open),
          }, el('span', { class: 'kw-pt-drawer-bars', 'aria-hidden': 'true' })),
        ]),
      ...(controlled === undefined
        ? [el('label', { key: '__drawer-scrim', for: `${drawerId}-toggle`, class: 'kw-pt-drawer-scrim', 'data-kw-drawer-scrim': '', 'aria-hidden': 'true' })]
        : [el('button', { key: '__drawer-scrim', type: 'button', class: 'kw-pt-drawer-scrim', 'data-kw-drawer-scrim': '', 'aria-hidden': 'true', tabindex: -1, onClick: () => controlled.onOpenChange(false) })]),
      el('aside', {
        key: '__drawer',
        id: drawerId,
        class: 'kw-pt-drawer',
        'data-kw-drawer': '',
        role: 'dialog',
        // 开着才是模态：关着时抽屉是 inert + aria-hidden，声明模态没有意义。
        'aria-modal': open ? 'true' : undefined,
        'aria-label': '导航侧栏',
        'aria-hidden': controlled === undefined ? undefined : (open ? undefined : 'true'),
      }, ...model.drawers.map((cell) => regionNode(cell, false))),
    ]
    : [];

  return el(
    'div',
    {
      class: 'kw-pt',
      'data-kw-partition': model.layoutId,
      // 与 React 绑定同义的三个属性：外观档、密度、已声明的动效种类。DOM 契约一字不差。
      'data-kw-profile': model.profile,
      'data-kw-density': model.appearanceDensity,
      'data-kw-motion': model.motion.length === 0 ? 'none' : model.motion.join(' '),
      'data-kw-drawer-state': controlled === undefined ? undefined : (open ? 'open' : 'closed'),
      'data-kw-breakpoint': props.bootPending === true ? undefined : model.breakpoint,
      'data-kw-boot': props.bootPending === true ? 'pending' : undefined,
      'data-kw-min-width': props.minWidth === undefined ? undefined : String(props.minWidth),
      style: styleObjectOf(model.style),
    },
    ...model.cells.map((cell) => regionNode(cell, true)),
    ...(model.floating.length > 0
      ? [el('div', { key: '__floating', class: 'kw-pt-floating', 'data-kw-floating': '' },
        ...model.floating.map((slot) => slotNode(slot, { regionId: 'overlay', label: '浮层', axis: 'row', density: 'regular', className: '', regionCss: '', sticky: 'none', slots: [] } as never)))]
      : []),
    ...drawers,
  ) as VNode;
}

/** 按布局档渲染：几何由 `createPartitionModel` 推导。 */
function renderShell(props: PartitionShellProps): VNode {
  return renderModelVue(props, createPartitionModel(props.layout, props.breakpoint ?? 'desktop', props.algorithm ?? props.layout.defaultLayout));
}

/** 与 React 侧同名的工厂：拿到的是组件，两套绑定只在“怎么建节点”上不同。 */
export function createPartitionShellVueBinding() {
  return defineComponent({
    name: 'PartitionShell',
    props: {
      layout: { type: Object as PropType<PartitionLayout>, required: true },
      algorithm: { type: String as PropType<string | undefined>, required: false, default: undefined },
      breakpoint: { type: String as PropType<ShellBreakpoint | undefined>, required: false, default: undefined },
      renderSlot: { type: Function as PropType<PartitionShellProps['renderSlot']>, required: false, default: undefined },
      regionClassName: { type: Function as PropType<PartitionShellProps['regionClassName']>, required: false, default: undefined },
      renderRegionFill: { type: Function as PropType<PartitionShellProps['renderRegionFill']>, required: false, default: undefined },
      drawer: { type: Object as PropType<PartitionShellProps['drawer']>, required: false, default: undefined },
    },
    setup(props) {
      return () => renderShell(props as PartitionShellProps);
    },
  });
}

/** 按模型渲染：客户端接管时模型已算好，这里只画不重算，与 React 侧的模型视图一一对应。 */
export function createPartitionShellModelVueBinding() {
  return defineComponent({
    name: 'PartitionShellModelView',
    props: {
      model: { type: Object as PropType<PartitionShellModel>, required: true },
      bootPending: { type: Boolean as PropType<boolean | undefined>, required: false, default: undefined },
      minWidth: { type: Number as PropType<number | undefined>, required: false, default: undefined },
      renderSlot: { type: Function as PropType<PartitionShellModelProps['renderSlot']>, required: false, default: undefined },
      regionClassName: { type: Function as PropType<PartitionShellModelProps['regionClassName']>, required: false, default: undefined },
      renderRegionFill: { type: Function as PropType<PartitionShellModelProps['renderRegionFill']>, required: false, default: undefined },
      drawer: { type: Object as PropType<PartitionShellModelProps['drawer']>, required: false, default: undefined },
    },
    setup(props) {
      return () => renderModelVue(props as PartitionShellModelProps, props.model as PartitionShellModel);
    },
  });
}
