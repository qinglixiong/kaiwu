/**
 * Vue 预览渲染适配器：保留位。
 *
 * 位置在，实现未到：资产中心的预览宿主当前只经 React 视图渲染。真实 Vue 消费方出现时，
 * 按 `../react/factories.ts` 的同形状补 REACT→VUE 工厂表，并在预览宿主里按渲染框架登记。
 */
export const RESERVED_REASON =
  'Vue 预览渲染适配器尚未实现：等真实 Vue 消费方出现时按 react/factories.ts 的同形状补 createVuePreviewFactories';

export function createVuePreviewFactories(): never {
  throw new Error(RESERVED_REASON);
}
