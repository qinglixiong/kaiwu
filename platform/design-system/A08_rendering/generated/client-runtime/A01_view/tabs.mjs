// A01 视图层 · Tabs 标准声明式 API（页签 + 面板）
//   Tabs({ tabs: [{ id, label, panel?, disabled? }], value, label, variant })
// 结构对齐 WAI-ARIA APG Tabs：tablist/tab/tabpanel + aria-selected + roving tabindex；
// 方向键/Home/End 漫游焦点与选中切换由 A02 控制器负责，外观在 A10 look.css。
import { h, fragment } from './headless/vnode.mjs';
import { assertProps, pickEnum } from './standard-props.mjs';

const PROPS = ['tabs', 'value', 'label', 'variant'];
const VARIANTS = Object.freeze(['underline', 'enclosed']);

export function Tabs(props = {}, content) {
  assertProps('Tabs', props, PROPS);
  const variant = pickEnum('Tabs', 'variant', props.variant, VARIANTS, 'underline');
  const tabs = props.tabs;
  if (!Array.isArray(tabs) || tabs.length === 0) throw new TypeError('Tabs 属性 tabs 必须是非空数组 [{ id, label, panel?, disabled? }]');
  for (const t of tabs) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || typeof t.label !== 'string') {
      throw new TypeError('Tabs 每个页签必须是 { id, label, panel?, disabled? }');
    }
  }
  const firstEnabled = tabs.find((t) => !t.disabled) || tabs[0];
  const selectedId = props.value !== undefined && tabs.some((t) => t.id === props.value) ? props.value : firstEnabled.id;
  const selected = tabs.find((t) => t.id === selectedId);
  return fragment([
    h(
      'div',
      {
        class: 'tabs',
        role: 'tablist',
        'aria-label': props.label || '页签',
        'data-variant': variant,
      },
      tabs.map((t) => {
        const isSelected = t.id === selectedId;
        return h(
          'button',
          {
            type: 'button',
            class: 'tabs__tab',
            role: 'tab',
            id: `${t.id}-tab`,
            'aria-selected': isSelected ? 'true' : 'false',
            'aria-controls': `${t.id}-panel`,
            tabindex: isSelected ? '0' : '-1',
            disabled: t.disabled || undefined,
            'data-state': t.disabled ? 'disabled' : isSelected ? 'selected' : 'default',
            'data-variant': variant,
          },
          t.label,
        );
      }),
    ),
    ...tabs.map((t) =>
      h(
        'div',
        {
          class: 'tabs__panel',
          role: 'tabpanel',
          id: `${t.id}-panel`,
          'aria-labelledby': `${t.id}-tab`,
          tabindex: '0',
          hidden: t.id === selectedId ? undefined : true,
        },
        t.panel ?? (t.id === selectedId && content !== undefined && content !== null ? content : ''),
      ),
    ),
  ]);
}
