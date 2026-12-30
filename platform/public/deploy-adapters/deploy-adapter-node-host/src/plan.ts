/**
 * plan 与 planCleanup：纯函数，只读声明不碰宿主。
 * 保留位——签名与返回形状先定死，实现随 node-host 宿主端口落地时补，被调用即抛错。
 */
import type {
  AdapterEnvConfig,
  AdapterPlan,
  AdapterResult,
  CleanupPlanDraft,
  CleanupResourceInput,
  DeploymentManifestView,
} from '../contract.d.ts';
import { RESERVED_REASON } from './reserved.ts';

export function plan(
  _manifest: DeploymentManifestView,
  _profile: unknown,
  _envConfig: AdapterEnvConfig,
): AdapterResult<AdapterPlan> {
  throw new Error(RESERVED_REASON);
}

export function planCleanup(_resources: readonly CleanupResourceInput[]): AdapterResult<CleanupPlanDraft> {
  throw new Error(RESERVED_REASON);
}
