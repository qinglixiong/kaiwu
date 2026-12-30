/** 适配器描述：唯一不随实现变动的一层，资产目录、权限预检与依赖落盘都只读它。 */
import type { AdapterDescriptor } from '../contract.d.ts';
import descriptorJson from '../adapter.json' with { type: 'json' };

export const ADAPTER_DESCRIPTOR = descriptorJson as unknown as AdapterDescriptor;

export function getAdapterDescriptor(): AdapterDescriptor {
  return ADAPTER_DESCRIPTOR;
}
