/**
 * React 薄绑定：注入 createElement / Fragment，不 import React。
 * 结构与 console / topnav 的绑定同形，DOM 契约（格子 + `data-kw-region` / `data-kw-slot` 锚点）保持一致。
 */

import type { PartitionCell, PartitionShellModel, PartitionSlotEntry } from '../assembly.ts';
import { createPartitionModel } from '../assembly.ts';
import type { PartitionLayout } from '../declaration.ts';
import type { ShellBreakpoint } from '../../../../../../public/contracts/shell-slots/src/index.ts';

export interface PartitionReactApi {
  readonly createElement: (type: unknown, props?: unknown, ...children: unknown[]) => unknown;
  readonly Fragment: unknown;
}

/** 槽位注入上下文：槽位自己 + 它落的区（长什么样由形态定：竖条里是树，横带里是图标行或入口按钮）。 */
export interface PartitionSlotContext {
  readonly slot: PartitionSlotEntry;
  readonly regionId: string;
  readonly axis: PartitionCell['axis'];
  /** 这个区是不是主内容区——应用只会往这里灌内容，槽位布局需要按它区分「贴着内容」还是「浮在内容上」。 */
  readonly main: boolean;
  /** 区域密度：icon 档只能放图标，compact 档放短控件，regular 档放完整控件。 */
  readonly density: PartitionCell['density'];
}

export interface PartitionShellProps {
  /** 这套外壳下用哪套算法档（`layouts/<id>.json`）；缺省用外壳声明的默认档。 */
  readonly algorithm?: string;
  readonly layout: PartitionLayout;
  readonly breakpoint?: ShellBreakpoint;
  /**
   * 首屏骨架标记：服务端渲染时还没有实测宽，此时外壳不能宣称自己处在某个档位。
   * 页面壳按 `data-kw-min-width` 决定先藏起来还是保留，客户端接管后这个标记自然消失。
   */
  readonly bootPending?: boolean | undefined;
  /** 这套外壳在最宽档下最少需要多宽；给首屏防闪脚本用。 */
  readonly minWidth?: number | undefined;
  /**
   * 槽位内容注入。给了就渲染真内容，不给则渲染呈现形态标签（骨架态）。
   * 注入内容由外层包一层带 `data-kw-slot` 锚点的容器，锚点契约不变。
   */
  readonly renderSlot?: (context: PartitionSlotContext) => unknown;
  /** 区域级外壳样式注入（例如给侧区加底色、给顶区加分隔线）；返回 undefined 用外壳默认。 */
  readonly regionClassName?: (cell: PartitionCell) => string | undefined;
  /**
   * 区域内一个槽位都没有时的填充（例如窄图标条只放一级分区图标）。
   * 区域内容由外壳实现决定，不新增槽位、也不把区域身份写死成某个槽位。
   */
  readonly renderRegionFill?: (cell: PartitionCell) => unknown;
  /**
   * 受控抽屉：宿主接管后（客户端接管、真实应用页）用它把开合交给 React 状态，
   * 于是 Esc、焦点归还、滚动锁这些行为可以挂在同一套状态上；不给时退回复选框，
   * 首屏与静态导出因此都不需要运行状态。
   */
  readonly drawer?: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void };
}

/** 模型视图的 props：已经算好的模型直接给，绑定不再重算几何（客户端接管走这条路）。 */
export interface PartitionShellModelProps {
  readonly model: PartitionShellModel;
  readonly bootPending?: boolean | undefined;
  readonly minWidth?: number | undefined;
  readonly renderSlot?: (context: PartitionSlotContext) => unknown;
  readonly regionClassName?: (cell: PartitionCell) => string | undefined;
  readonly renderRegionFill?: (cell: PartitionCell) => unknown;
  readonly drawer?: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void };
}

/**
 * 几何产物是一段 CSS 声明文本（静态导出与字符串模板直接可用）；
 * React 的 `style` 只吃对象，所以在这里做一次解析，不另存一份几何。
 */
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

/**
 * 模型 → DOM 的唯一渲染路径。`PartitionShell`（按布局推导模型）与模型视图（直接吃模型）
 * 都走这里，所以「服务端首屏」和「客户端接管」画出来的结构不可能不一样——
 * 差异只可能来自模型，而模型只有一份求值器。
 */
function renderModel(
  React: PartitionReactApi,
  model: PartitionShellModel,
  props: Omit<PartitionShellModelProps, 'model'>,
) {
  const filled = props.renderSlot !== undefined;
  const slotNode = (slot: PartitionSlotEntry, cell: PartitionCell, key: string) => {
    // 不可承载：没有任何形态属于这个容器。不冒充正常形态，插一个明确的标记节点，
    // 让预览与真实页面都看得见「这里放不了」，而不是悄悄消失或硬塞一个形状。
    // 这一格多大由求值结果说，不由内容说：分到的像素直接写成 CSS 变量，样式表只管照着摆。
    const shareStyle = { '--kw-pt-slot-width': `${slot.share.width}px`, '--kw-pt-slot-height': `${slot.share.height}px` };
    if (slot.presentation === undefined) {
      return React.createElement('span', {
        key,
        className: 'kw-pt-slot kw-pt-slot-unhostable',
        'data-kw-slot': slot.id,
        'data-kw-unhostable': '',
        style: shareStyle,
      });
    }
    const injected = props.renderSlot?.({ slot, regionId: cell.regionId, axis: cell.axis, main: cell.slots.some((item) => item.id === 'main'), density: cell.density });
    return React.createElement(
      injected === undefined ? 'span' : 'div',
      {
        key,
        className: injected === undefined ? 'kw-pt-slot' : 'kw-pt-slot kw-pt-fill',
        'data-kw-slot': slot.id,
        'data-kw-presentation': slot.presentation,
        style: shareStyle,
      },
      injected === undefined ? slot.presentation : injected,
    );
  };
  /**
   * 空区域的填充：只有实现真的给了内容才包一层容器，返回空就当这个区确实是空的（例如页内面板暂时无内容）。
   */
  const regionFillOf = (cell: PartitionCell) => {
    if (!filled || cell.slots.length > 0 || props.renderRegionFill === undefined) return [];
    const content = props.renderRegionFill(cell);
    if (content === undefined || content === null) return [];
    return [React.createElement('div', { key: `${cell.regionId}-fill`, className: 'kw-pt-region-fill' }, content)];
  };
  const regionNode = (cell: PartitionCell, inGrid: boolean) =>
    React.createElement(
      'section',
      {
        key: cell.regionId,
        className: `kw-pt-region ${cell.className}${filled ? ' kw-pt-filled' : ''}${props.regionClassName?.(cell) ? ` ${props.regionClassName(cell)}` : ''}`,
        // 区域名就是 grid-template-areas 里的名字，靠它落格；抽屉里的区不落格。
        style: inGrid ? { gridArea: cell.regionId, ...styleObjectOf(cell.regionCss) } : { ...styleObjectOf(cell.regionCss) },
        'data-kw-region': cell.regionId,
        'data-kw-region-axis': cell.axis,
        'data-kw-region-sticky': cell.sticky,
        'data-kw-region-main': cell.slots.some((slot) => slot.id === 'main') ? '' : undefined,
        // 密度写进 DOM：抽屉里图标条要横排、面板要竖排，CSS 靠它区分，不靠类名猜。
        'data-kw-region-density': cell.density,
      },
      ...(filled ? [] : [React.createElement('span', { key: `${cell.regionId}-label`, className: 'kw-pt-region-label' }, cell.label)]),
      // 区内三段：区首（标识）→ 主体（撑满、可滚）→ 区尾（辅助）。多个槽位挤一个区时靠它分层，不靠各自 margin。
      ...(['leading', 'body', 'trailing'] as const)
        .map((section) => {
          const inSection = cell.slots.filter((slot) => slot.section === section);
          if (inSection.length === 0) return null;
          return React.createElement(
            'div',
            { key: `${cell.regionId}-${section}`, className: `kw-pt-section is-${section}`, 'data-kw-section': section },
            ...inSection.map((slot) => slotNode(slot, cell, slot.id)),
          );
        })
        .filter((node) => node !== null),
      ...regionFillOf(cell),
    );

  /**
   * 窄档被摘出网格的区域改成抽屉：没有入口的抽屉等于功能不可达，
   * 所以外壳自己给开合入口与遮罩，不要求每个应用各写一遍。
   *
   * 两种承载方式，语义层一致、状态层不同：
   * - 未受控（首屏 / 静态导出）：复选框承载开合，免状态、SSR 可渲染；
   * - 受控（客户端接管 / 真实应用页）：按钮 + `aria-expanded` + `aria-controls`，
   *   Esc、焦点归还、滚动锁由 `attachDrawerA11y` 挂在同一份状态上。
   * 两条路给的是同一棵标记树，只有开合控件换了承担者。
   */
  const drawerId = `kw-pt-drawer-${model.layoutId}`;
  const drawers = model.drawers.length > 0
    ? (() => {
      const controlled = props.drawer;
      const open = controlled?.open === true;
      const control = controlled === undefined
        ? [
          React.createElement('input', {
            key: '__drawer-toggle',
            type: 'checkbox',
            id: `${drawerId}-toggle`,
            className: 'kw-pt-drawer-toggle',
            'aria-controls': drawerId,
            'aria-label': '侧栏开合',
          }),
          React.createElement('label', {
            key: '__drawer-open',
            htmlFor: `${drawerId}-toggle`,
            className: 'kw-pt-drawer-open',
            'data-kw-drawer-open': '',
            role: 'button',
            tabIndex: 0,
          }, React.createElement('span', { className: 'kw-pt-drawer-bars', 'aria-hidden': 'true' })),
        ]
        : [
          React.createElement('button', {
            key: '__drawer-open',
            type: 'button',
            className: 'kw-pt-drawer-open',
            'data-kw-drawer-open': '',
            'aria-expanded': open ? 'true' : 'false',
            'aria-controls': drawerId,
            'aria-label': open ? '收起侧栏' : '展开侧栏',
            onClick: () => controlled.onOpenChange(!open),
          }, React.createElement('span', { className: 'kw-pt-drawer-bars', 'aria-hidden': 'true' })),
        ];
      const scrim = controlled === undefined
        ? React.createElement('label', {
          key: '__drawer-scrim',
          htmlFor: `${drawerId}-toggle`,
          className: 'kw-pt-drawer-scrim',
          'data-kw-drawer-scrim': '',
          'aria-hidden': 'true',
        })
        : React.createElement('button', {
          key: '__drawer-scrim',
          type: 'button',
          className: 'kw-pt-drawer-scrim',
          'data-kw-drawer-scrim': '',
          'aria-hidden': 'true',
          tabIndex: -1,
          onClick: () => controlled.onOpenChange(false),
        });
      return [
        ...control,
        scrim,
        React.createElement(
          'aside',
          {
            key: '__drawer',
            id: drawerId,
            className: 'kw-pt-drawer',
            'data-kw-drawer': '',
            role: 'dialog',
            // 开着才是模态：关着时抽屉是 inert + aria-hidden，声明模态没有意义。
            'aria-modal': open ? 'true' : undefined,
            'aria-label': '导航侧栏',
            ...(controlled === undefined ? {} : { 'aria-hidden': open ? undefined : 'true' }),
          },
          ...model.drawers.map((cell) => regionNode(cell, false)),
        ),
      ];
    })()
    : [];
  return React.createElement(
    'div',
    {
      className: 'kw-pt',
      'data-kw-partition': model.layoutId,
      // 外观档与密度写进 DOM：外观语汇由 `appearance/profiles/<id>.css` 按这个属性覆盖令牌，
      // 几何仍由内联 grid 决定——换外观不牵动布局，换布局不牵动外观。
      'data-kw-profile': model.profile,
      'data-kw-density': model.appearanceDensity,
      // 动效只对这套布局声明过的种类生效（空值表示这套档不做过渡）。
      'data-kw-motion': model.motion.length === 0 ? 'none' : model.motion.join(' '),
      // 受控时开合状态写在根上：CSS 由状态而不是由 :checked 决定抽屉是否展开。
      'data-kw-drawer-state': props.drawer === undefined ? undefined : props.drawer.open ? 'open' : 'closed',
      // 首屏骨架不宣称档位（还没有实测宽）；客户端接管后才带上真实档。
      'data-kw-breakpoint': props.bootPending === true ? undefined : model.breakpoint,
      'data-kw-boot': props.bootPending === true ? 'pending' : undefined,
      'data-kw-min-width': props.minWidth === undefined ? undefined : String(props.minWidth),
      style: styleObjectOf(model.style),
    },
    ...model.cells.map((cell) => regionNode(cell, true)),
    ...(model.floating.length > 0
      ? [
        React.createElement(
          'div',
          { key: '__floating', className: 'kw-pt-floating', 'data-kw-floating': '' },
          ...model.floating.map((slot) => slotNode(slot, { regionId: 'overlay', label: '浮层', axis: 'row', density: 'regular', className: '', regionCss: '', slots: [] }, slot.id)),
        ),
      ]
      : []),
    ...drawers,
  );
}

/** 按布局档渲染：几何由 `createPartitionModel` 推导，服务端首屏与整页应用都走这里。 */
export function createPartitionShellBinding(React: PartitionReactApi) {
  return function PartitionShell(props: PartitionShellProps) {
    const model: PartitionShellModel = createPartitionModel(props.layout, props.breakpoint ?? 'desktop', props.algorithm ?? props.layout.defaultLayout);
    const { layout: _layout, algorithm: _algorithm, breakpoint: _breakpoint, ...rest } = props;
    return renderModel(React, model, rest);
  };
}

/**
 * 按模型渲染：客户端接管时模型已经由服务端算好并随载荷送达，这里只画不重算。
 * 这一条是「预览与运行时同源」在结构上的落点——两条入口共用 `renderModel`，
 * 不存在第二份「预览专用」的装配逻辑。
 */
export function createPartitionShellModelBinding(React: PartitionReactApi) {
  return function PartitionShellModelView(props: PartitionShellModelProps) {
    const { model, ...rest } = props;
    return renderModel(React, model, rest);
  };
}
