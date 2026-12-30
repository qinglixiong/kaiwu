/**
 * Worker 宿主：保留位。
 *
 * 位置与 node-http / static-export 对称：同一个 `createAppDocumentHost` 接到 fetch 处理器
 * （Cloudflare Workers / Bun / Deno Deploy 同一形状）。实现随真实托管出现时补。
 */
import type { HostRuntime } from '../index.ts';

export const RESERVED_REASON = 'Worker 宿主尚未实现：等真实 Worker 托管（Cloudflare Workers / Bun / Deno Deploy）出现时补 fetch 处理器接线';

export const workerHost: HostRuntime = {
  runtime: 'worker',
  status: 'reserved',
  longRunning: true,
  documentHost: 'platform/app/host.ts',
};

export interface WorkerHostRequest {
  readonly request: Request;
}

/** 保留位的接线函数：签名先定死，实现随后补。 */
export const createWorkerHost = (_input: WorkerHostRequest): never => {
  throw new Error(RESERVED_REASON);
};
