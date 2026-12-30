/** 独立 frame 壳适配器：外壳整块跑在自己的文档里，靠 postMessage 与宿主通信。位置已留、实现未到。 */
import type { ShellAdapter } from '../index.ts';

export const RESERVED_REASON =
  '外壳适配器 iframe 是保留位：布局声明 adapter=iframe 已可校验，但独立 frame 外壳尚未接线；'
  + '接线方式＝在此实现 mount(host, slots) 并把 status 改为 available。';

export const iframeShellAdapter: ShellAdapter = {
  kind: 'iframe',
  status: 'reserved',
  hostShape: 'frame',
  reservedReason: RESERVED_REASON,
};
