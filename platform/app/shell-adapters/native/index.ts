/** 原生壳适配器：布局槽位直接生成文档 DOM，当前唯一已接线形态。 */
import type { ShellAdapter } from '../index.ts';

export const nativeShellAdapter: ShellAdapter = {
  kind: 'native',
  status: 'available',
  hostShape: 'document',
};
