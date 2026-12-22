// A08 渲染与平台绑定层 · 无头组件运行时（宿主无关的装配：契约 → 控制器 → 渲染模型）
// 任何宿主绑定（DOM / React / Vue / React Native / Web Components）都只需这一套装配：
//   props 进控制器 → state 变化通知宿主重渲染 → renderComponent(name,{props,state,dispatch}) 得 VNode。
import { headless } from '#a02';
import { renderComponent, COMPONENT_NAMES, HEADLESS_COMPONENTS, HEADLESS_PROTOCOLS } from '#a01';
import { CONTROLLER_PROTOCOL } from '#a02';

export function componentContract(name) {
  const def = HEADLESS_COMPONENTS[name];
  if (!def) throw new Error(`未知无头组件：${name}`);
  return def;
}

const EMPTY_STATE = Object.freeze({});
function passiveController(props) {
  let p = { ...props };
  const subs = new Set();
  let dead = false;
  return {
    name: 'passive',
    protocol: CONTROLLER_PROTOCOL,
    getState: () => EMPTY_STATE,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    dispatch: () => false,
    setProps(patch = {}) { p = { ...p, ...patch }; for (const f of [...subs]) f(EMPTY_STATE); },
    destroy() { dead = true; subs.clear(); void dead; },
  };
}

export function createComponentController(name, props = {}) {
  const def = componentContract(name);
  if (!def.controller) return passiveController(props);
  const factory = headless[def.controller];
  if (typeof factory !== 'function') throw new Error(`A02 缺少控制器工厂：${def.controller}`);
  return factory(props);
}

export function renderHeadless(name, ctx) {
  return renderComponent(name, ctx);
}

export const HEADLESS_NAMES = COMPONENT_NAMES;
export const PROTOCOLS = HEADLESS_PROTOCOLS;
export { HEADLESS_COMPONENTS, renderComponent };
