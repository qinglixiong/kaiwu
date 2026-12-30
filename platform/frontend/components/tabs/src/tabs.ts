/** Tabs 组件（页内页签）：无头状态机。
 * 行为对齐 WAI-ARIA Tabs：tablist / tab / tabpanel、roving tabindex、方向键切换；
 * React 视图由 bindings/react.ts 产出，横向溢出由标准行容器承载。 */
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
