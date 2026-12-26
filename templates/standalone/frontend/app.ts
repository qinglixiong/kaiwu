/** 前端纯视图模型：无 DOM、无网络、无平台依赖。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { HealthData } from '../contracts/types.d.ts';

export interface HomeViewModel {
  title: string;
  service: string;
  healthy: boolean;
  statusText: string;
}

export function createHomeViewModel(title: string, health: HealthData | null): HomeViewModel {
  const healthy = health?.status === 'ok';
  return {
    title,
    service: CONSTANTS.SERVICE_NAME,
    healthy,
    statusText: healthy ? '服务健康' : '等待服务',
  };
}