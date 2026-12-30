/** 自定义元素壳适配器：外壳做成 Web Component、由浏览器自管生命周期。位置已留、实现未到。 */
import type { ShellAdapter } from '../index.ts';

export const RESERVED_REASON =
  '外壳适配器 web-component 是保留位：布局声明 adapter=web-component 已可校验，但自定义元素外壳尚未接线；'
  + '接线方式＝在此实现 mount(host, slots) 并把 status 改为 available。';

export const webComponentShellAdapter: ShellAdapter = {
  kind: 'web-component',
  status: 'reserved',
  hostShape: 'custom-element',
  reservedReason: RESERVED_REASON,
};
