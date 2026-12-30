// 列表页模板 · 声明式结构入口（品牌自有实现：按《设计系统与组件标准》§7.2 列表页口径）
//   ListTemplate({ state, header, toolbar, collection, footer, stateTitle, stateDescription, stateAction })
// 只定义单页骨架的区域顺序、必备状态与响应式约束，不含具体业务数据；
// 区域内容由宿主用组件公开入口组合后注入，外观在 appearance/look.css。
import { h, fragment, cls, assertProps, pickEnum, pickDataAriaProps } from '#kaiwu/view-runtime';
import type { VNode, VNodeChild } from '#kaiwu/view-runtime';

export type ListTemplateState = 'normal' | 'loading' | 'empty' | 'no-results' | 'error' | 'batch' | 'row-actions';
export type ListTemplateSlot = VNode | string | number | null | undefined | false | ReadonlyArray<VNode | string | number | null | undefined | false>;

export interface ListTemplateProps {
  state?: ListTemplateState;
  header?: ListTemplateSlot;
  toolbar?: ListTemplateSlot;
  collection?: ListTemplateSlot;
  footer?: ListTemplateSlot;
  stateTitle?: string;
  stateDescription?: string;
  stateAction?: ListTemplateSlot;
  id?: string;
  'aria-label'?: string;
  [key: string]: unknown;
}

const PROPS: readonly string[] = [
  'state', 'header', 'toolbar', 'collection', 'footer',
  'stateTitle', 'stateDescription', 'stateAction', 'id', 'aria-label',
];
const STATES: readonly ListTemplateState[] = Object.freeze(['normal', 'loading', 'empty', 'no-results', 'error', 'batch', 'row-actions']);
const STATE_VIEWS = new Set<ListTemplateState>(['loading', 'empty', 'no-results', 'error']);
const STATE_DEFAULTS: Readonly<Record<'empty' | 'no-results' | 'error', readonly [string, string]>> = Object.freeze({
  empty: ['还没有数据', '这里的内容会出现在列表中。'],
  'no-results': ['没有匹配的结果', '换一个关键词，或清空筛选条件。'],
  error: ['列表加载失败', '稍后重试；如果仍然失败，请检查数据来源。'],
});

/** 数组槽位包成 fragment，避免嵌套数组进入静态序列化。 */
function slot(value: unknown): VNodeChild {
  if (Array.isArray(value)) return fragment(value);
  if (value === undefined || value === null || value === false) return null;
  return value as VNodeChild;
}

export function ListTemplate(props: ListTemplateProps = {}): VNode {
  assertProps('ListTemplate', props, PROPS, { allowDataAria: true });
  const state = pickEnum('ListTemplate', 'state', props.state, STATES, 'normal');
  const dataProps = pickDataAriaProps(props, PROPS);

  const showStateView = STATE_VIEWS.has(state);
  let viewBody: VNodeChild = null;
  if (state === 'loading') {
    viewBody = h('div', { class: 'template-list__state', 'data-state-view': 'loading', role: 'status', 'aria-live': 'polite' }, [
      h('span', { class: 'template-list__sr' }, '正在加载列表'),
      ...Array.from({ length: 4 }, () => h('span', { class: 'template-list__skeleton', 'aria-hidden': 'true' })),
    ]);
  } else if (showStateView) {
    const key = state as 'empty' | 'no-results' | 'error';
    const [defaultTitle, defaultDescription] = STATE_DEFAULTS[key];
    viewBody = h('div', { class: cls('template-list__state', key === 'error' ? 'is-danger' : 'is-muted'), 'data-state-view': state, role: key === 'error' ? 'alert' : 'status' }, [
      h('p', { class: 'template-list__state-title' }, props.stateTitle ?? defaultTitle),
      h('p', { class: 'template-list__state-desc' }, props.stateDescription ?? defaultDescription),
      props.stateAction === undefined ? null : h('div', { class: 'template-list__state-action' }, slot(props.stateAction)),
    ]);
  } else {
    viewBody = slot(props.collection);
  }

  const collection = h('section', {
    class: 'template-list__collection',
    'data-region': 'collection',
    ...(state === 'loading' ? { 'aria-busy': 'true' } : {}),
  }, viewBody);

  return h('div', {
    class: 'template-list',
    'data-template': 'list',
    'data-state': state,
    id: props.id,
    'aria-label': props['aria-label'],
    ...dataProps,
  }, [
    props.header === undefined ? null : h('header', { class: 'template-list__header', 'data-region': 'page-header' }, slot(props.header)),
    props.toolbar === undefined ? null : h('div', { class: 'template-list__toolbar', 'data-region': 'toolbar' }, slot(props.toolbar)),
    collection,
    props.footer === undefined ? null : h('footer', { class: 'template-list__footer', 'data-region': 'footer' }, slot(props.footer)),
  ]);
}

export { h, cls, fragment, text, escapeHtml, renderToHtml, assertProps, pickEnum, pickDataAriaProps, SERIALIZE_PROTOCOL } from '#kaiwu/view-runtime';
