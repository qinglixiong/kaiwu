import A02_INTENTS from '../contracts/intents.json' with { type: 'json' };
import A02_FOCUS from '../contracts/focus.json' with { type: 'json' };
import A02_KEYS from '../contracts/keys.json' with { type: 'json' };

// design-system/A02_interaction 层公开面（#a02 唯一正门）：
// 既有 behaviors（旧交互模型）+ 无头项目行为内核（框架无关控制器，行业 Headless 模式）+ 声明式交互契约。
export * from '../behaviors/index.mjs';
export * as headless from './headless/index.mjs';
export { CONTROLLER_PROTOCOL, createStore, defineController } from './headless/core.mjs';
// S41 标准组件声明式交互入口（Button；状态归 A03，行为归 A02）
export { createButtonController } from './button.mjs';
// S42 Table 标准组件交互控制器（排序/筛选/分页/选择/列状态/键盘列宽）
export { createTableController } from './table.mjs';
// S44 前置 · 标准组件基础补齐：无头交互控制器（Input/Select/Dialog/Tabs/Tooltip/Toast）
export { createInputController } from './input.mjs';
export { createSelectController } from './select.mjs';
export { createDialogController } from './dialog.mjs';
export { createTabsController } from './tabs.mjs';
export { createTooltipController } from './tooltip.mjs';
export { createToastController } from './toast.mjs';
// 浮层补齐：Popover / Menu 标准控制器
export { createPopoverController } from './popover.mjs';
export { createMenuController } from './menu.mjs';
export const INTERACTION_BOOT = Object.freeze({ intents: A02_INTENTS, focus: A02_FOCUS, keys: A02_KEYS });
