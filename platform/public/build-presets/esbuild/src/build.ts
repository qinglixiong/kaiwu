/**
 * esbuild 打包预设：保留位。
 *
 * 位置与 `../ts-node` 对称：一个预设只回答「怎么把源码打成产物」，不掺应用装配。
 * 实现随真实消费者（当前模板的自写 esbuild 配置）迁到本预设时补，被调用即抛错。
 */
import type { BundleEntryInput, BundleOptions, BundleResult } from '../contract.d.ts';

export const RESERVED_REASON =
  'esbuild 打包预设尚未实现：等模板里自写的 esbuild 配置迁到本预设时补 bundleEntry';

export async function bundleEntry(_input: BundleEntryInput, _options: BundleOptions = {}): Promise<BundleResult> {
  throw new Error(RESERVED_REASON);
}
