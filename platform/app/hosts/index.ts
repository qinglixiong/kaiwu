/**
 * 宿主运行时登记：请求怎么进入装配层、产物怎么落到运行环境，一家运行环境一个目录。
 *
 * 宿主只吃「已装配的应用上下文 + 前端资源根」，不关心进程模型。`available` 为已接线，
 * `reserved` 为位置已留、实现未到；保留位被选中即抛错。
 */
/** 实现状态：`available` 可用；`reserved` 位置已留、实现未到。 */
export type HostRuntimeStatus = 'available' | 'reserved';

export interface HostRuntime {
  readonly runtime: string;
  readonly status: HostRuntimeStatus;
  /** 是否为长驻请求服务（false 表示构建期或事件驱动的短生命周期）。 */
  readonly longRunning: boolean;
  /** 文档装配入口：所有宿主共用，不各写一套判定。 */
  readonly documentHost: string;
}

export const HOST_RUNTIMES: Readonly<Record<string, HostRuntime>> = {
  'node-http': {
    runtime: 'node-http',
    status: 'available',
    longRunning: true,
    documentHost: 'platform/app/host.ts',
  },
  'static-export': {
    runtime: 'static-export',
    status: 'available',
    longRunning: false,
    documentHost: 'platform/app/host.ts',
  },
  worker: {
    runtime: 'worker',
    status: 'reserved',
    longRunning: true,
    documentHost: 'platform/app/host.ts',
  },
};

export function availableHostRuntimes(): readonly HostRuntime[] {
  return Object.values(HOST_RUNTIMES).filter((entry) => entry.status === 'available');
}
