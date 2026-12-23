// A02 行为层出口：全部是框架无关的纯逻辑。
// 上层（A01 组件、A08 绑定）通过这里把用户动作翻译成意图；本层不持有界面、不持有状态容器。

export { createDispatcher, validatePayload } from './core/dispatcher.mjs';
export { createLayerStack } from './core/layers.mjs';
export { createKeyboardRouter, createConditionSet, normalizeEvent, isImeKey } from './keyboard/router.mjs';
export { createFocusPolicy } from './focus/policy.mjs';
export { createButton } from './activation/button.mjs';
export { createInput, sanitizePaste } from './input/field.mjs';
export { createSelect } from './select/listbox.mjs';
export { createTable } from './table/grid.mjs';
export { createDialog } from './dialog/modal.mjs';
export { createTagList } from './tag/list.mjs';
export { createForm } from './form/form.mjs';
export { createNavigator } from './navigation/navigator.mjs';
export { createTabs } from './tabs/tablist.mjs';
export { createTooltip } from './tooltip/overlay.mjs';
export { createToast } from './toast/notice.mjs';
export { createPopover } from './popover/bubble.mjs';
export { createMenu } from './menu/dropdown.mjs';
