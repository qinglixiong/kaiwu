/** Vue 应用渲染器：保留位。兜底页与节点包装的位置已经留好，实现随真实 Vue 消费方补。 */
import type { AppRenderer } from '../../types.ts';
import { RESERVED_REASON } from './renderer.ts';

export const vueAppRenderer: AppRenderer = {
  render: () => {
    throw new Error(RESERVED_REASON);
  },
  notice: () => {
    throw new Error(RESERVED_REASON);
  },
  group: () => {
    throw new Error(RESERVED_REASON);
  },
};
