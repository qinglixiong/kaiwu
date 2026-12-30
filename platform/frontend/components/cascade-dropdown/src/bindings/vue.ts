/**
 * cascade-dropdown 的 Vue 宿主薄绑定：保留位。
 *
 * 与 `react.ts` 对称：注入 Vue 的 `h()` 与 VNode 形状，不 import vue、不打包框架运行时。
 * 结构仍由 cascade-dropdown 核心唯一产出，本文件只做节点翻译与 props 映射；实现随真实 Vue 消费方补。
 */
import type { CascadeDropdownTriggerProps } from '../../contract.d.ts';

export const RESERVED_REASON =
  'cascade-dropdown 的 Vue 绑定尚未实现：等真实 Vue 消费方出现时按 react.ts 同一形状补 h() 与事件映射';

/** 保留位：签名与 React 绑定同一形状，被调用即抛错，不静默降级。 */
export const createVueCascadeDropdownBinding = (_api: unknown, _props: CascadeDropdownTriggerProps): never => {
  throw new Error(RESERVED_REASON);
};
