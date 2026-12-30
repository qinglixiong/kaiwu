/** button 组件的公开入口：跨包只从这里消费，不 import 内部 src/。 */
export { Button } from './src/button.ts';
export { createReactButtonBinding, toReactButtonNode } from './src/bindings/react.ts';
export type { ReactButtonApi, ReactButtonProps } from './src/bindings/react.ts';
export { createButtonController } from './src/controller.ts';
export { buttonActions, buttonReducer, selectButtonBusy } from './src/state.ts';
export { h, cls, portal, fragment, text, iconVNode } from '#kaiwu/view-runtime';
export type { ButtonProps, ButtonVariant, ButtonTone, ButtonSize, ButtonState } from './contract.d.ts';
