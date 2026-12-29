/** Tabs 组件（页内页签）：纯状态与标准 HTML 渲染。
 * 行为对齐 WAI-ARIA Tabs：tablist / tab / tabpanel、roving tabindex、方向键切换；
 * 横向溢出由标准行容器承载，客户端行为见 bindings/react.ts。 */
export interface TabsItem {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface TabsProps {
  key: string;
  items: readonly TabsItem[];
  value?: string;
  ariaLabel: string;
  level?: 'primary' | 'secondary';
  inline?: boolean;
  /** 关闭网格快选浮层：用于行末已有独立级联下拉入口的行，点击已选页签不再弹出遮挡。 */
  disablePicker?: boolean;
}

export interface TabsState {
  active: string;
  pickerOpen: boolean;
  focusIndex: number;
}

export function resolveActive(props: Pick<TabsProps, 'items' | 'value'>): string {
  const enabled = props.items.filter((item) => !item.disabled);
  if (props.value && enabled.some((item) => item.id === props.value)) return props.value;
  return enabled[0]?.id ?? '';
}

export function initialState(props: Pick<TabsProps, 'items' | 'value'>): TabsState {
  const active = resolveActive(props);
  return { active, pickerOpen: false, focusIndex: Math.max(0, props.items.findIndex((item) => item.id === active)) };
}

export function selectTab(state: TabsState, items: readonly TabsItem[], id: string): TabsState {
  if (!items.some((item) => item.id === id && !item.disabled)) return state;
  return { ...state, active: id, pickerOpen: false, focusIndex: Math.max(0, items.findIndex((item) => item.id === id)) };
}

export function togglePicker(state: TabsState, open?: boolean): TabsState {
  return { ...state, pickerOpen: open === undefined ? !state.pickerOpen : open };
}

export function moveFocus(state: TabsState, items: readonly TabsItem[], key: 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End'): TabsState {
  const enabledIndexes = items.map((item, index) => (item.disabled ? -1 : index)).filter((index) => index >= 0);
  if (enabledIndexes.length === 0) return state;
  let next: number;
  if (key === 'Home') next = enabledIndexes[0]!;
  else if (key === 'End') next = enabledIndexes[enabledIndexes.length - 1]!;
  else {
    const current = enabledIndexes.indexOf(state.focusIndex);
    const from = current < 0 ? 0 : current;
    next = enabledIndexes[(from + (key === 'ArrowRight' ? 1 : -1) + enabledIndexes.length) % enabledIndexes.length]!;
  }
  const active = items[next]!.id;
  return { ...state, active, focusIndex: next, pickerOpen: false };
}

function esc(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

const ICON_GRID = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="2" width="4.5" height="4.5" rx="1"/><rect x="2" y="9.5" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1"/></svg>';
const ICON_PREV = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** 渲染标准页签行：根节点挂平台标准行容器 .kw-row，所有几何与颜色只消费令牌。 */
export function renderTabs(props: TabsProps): string {
  if (!props || typeof props.key !== 'string' || !props.key.trim()) throw new TypeError('Tabs 需要非空 key');
  if (!Array.isArray(props.items) || props.items.length === 0) throw new TypeError('Tabs 至少需要一个页签项');
  const key = props.key;
  const active = resolveActive(props);
  const level = props.level === 'secondary' ? ' is-secondary' : '';
  const inline = props.inline ? ' is-inline' : '';
  const noPicker = props.disablePicker ? ' is-no-picker' : '';
  const items = props.items.map((item) => {
    const selected = item.id === active;
    const count = item.count === undefined ? '' : `<span class="kw-tabs__count">${esc(item.count)}</span>`;
    return `<button type="button" class="kw-tabs__tab" role="tab" id="${esc(key)}-tab-${esc(item.id)}" data-kw-tabs-value="${esc(item.id)}" data-kw-tabs-label="${esc(item.label)}"${item.count === undefined ? '' : ` data-kw-tabs-count="${esc(item.count)}"`} aria-selected="${selected}" aria-controls="${esc(key)}-panel-${esc(item.id)}" tabindex="${selected ? '0' : '-1'}"${item.disabled ? ' disabled' : ''}><span class="kw-tabs__label">${esc(item.label)}</span>${count}</button>`;
  }).join('');
  return `<div class="kw-row kw-tabs${level}${inline}${noPicker}" data-kw-tabs="${esc(key)}">
    ${noPicker ? '' : `<button type="button" class="kw-tabs__trigger kw-tabs__grid" data-kw-tabs-grid aria-label="展开全部${esc(props.ariaLabel)}" aria-haspopup="true" aria-expanded="false" title="展开全部">${ICON_GRID}</button>`}
    <div class="kw-tabs__track" role="tablist" aria-label="${esc(props.ariaLabel)}" data-kw-tabs-track>${items}</div>
    <button type="button" class="kw-tabs__trigger kw-tabs__nav kw-tabs__nav--prev" data-kw-tabs-nav="-1" aria-label="向左滚动${esc(props.ariaLabel)}" title="向左">${ICON_PREV}</button>
    <button type="button" class="kw-tabs__trigger kw-tabs__nav kw-tabs__nav--next" data-kw-tabs-nav="1" aria-label="向右滚动${esc(props.ariaLabel)}" title="向右">${ICON_NEXT}</button>
    ${noPicker ? '' : '<div class="kw-tabs__popover" data-kw-tabs-popover hidden></div>'}
  </div>`;
}
