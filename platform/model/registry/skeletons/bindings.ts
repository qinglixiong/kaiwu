/**
 * 目标骨架接线能力声明（纯函数、零 node:*）：按维度描述执行阶段、生成文件与接线成熟度。
 * `wired` 仅表示骨架生成了对该实现公开契约的真实调用代码且有对应测试运行；
 * 不代表「部署已自动执行」「业务切换后无需测试」或「快照已写盘」。
 */
import type { ModelRealizationEntry } from '../../../public/contracts/model-system/src/index.ts';

export type BindingPhase =
  | 'application-runtime'
  | 'browser-runtime'
  | 'server-process'
  | 'build-time'
  | 'deploy-time'
  | 'declaration-only';

export type BindingStatus = 'wired' | 'metadata-only' | 'reserved' | 'unsupported';

export interface TargetBindingCapability {
  readonly slot: string;
  readonly realizationId: string;
  readonly phase: BindingPhase;
  readonly status: BindingStatus;
  readonly generatedFiles: readonly string[];
  readonly entrypoint?: string;
}

export const BINDING_PHASE_LABELS: Readonly<Record<BindingPhase, string>> = {
  'application-runtime': '页面运行时接线',
  'browser-runtime': '浏览器客户端接线',
  'server-process': '服务端进程接线',
  'build-time': '构建期接线',
  'deploy-time': '部署期接线（计划/授权执行）',
  'declaration-only': '声明描述',
};

/** 判断单个槽位 + 实现 id 在受控骨架中的真实接线方式（与 `skeletons/index.ts` 生成文件一一对应）。 */
export function describeDimensionBinding(slot: string, realizationId: string, entrypoint?: string): TargetBindingCapability {
  const extra = entrypoint !== undefined ? { entrypoint } : {};
  switch (slot) {
    case 'framework':
      return { slot, realizationId, phase: 'application-runtime', status: 'wired', generatedFiles: ['entry.ts', 'view.ts'], ...extra };
    case 'renderMode':
      return { slot, realizationId, phase: 'application-runtime', status: 'wired', generatedFiles: ['entry.ts'], ...extra };
    case 'storage':
      return { slot, realizationId, phase: 'application-runtime', status: 'wired', generatedFiles: ['storage.ts'], ...extra };
    case 'shellAdapter':
      return { slot, realizationId, phase: 'application-runtime', status: 'wired', generatedFiles: ['entry.ts'], ...extra };
    case 'client':
      return { slot, realizationId, phase: 'browser-runtime', status: 'wired', generatedFiles: ['client.ts'], ...extra };
    case 'host':
      if (realizationId === 'static-export') {
        return { slot, realizationId, phase: 'build-time', status: 'wired', generatedFiles: ['build.ts'], ...extra };
      }
      if (realizationId === 'node-http') {
        return { slot, realizationId, phase: 'server-process', status: 'wired', generatedFiles: ['server.ts'], ...extra };
      }
      return { slot, realizationId, phase: 'declaration-only', status: 'metadata-only', generatedFiles: ['target.ts'], ...extra };
    case 'buildPreset':
      return { slot, realizationId, phase: 'build-time', status: 'wired', generatedFiles: ['build.ts'], ...extra };
    case 'deployTarget':
      return { slot, realizationId, phase: 'deploy-time', status: 'wired', generatedFiles: ['deploy.ts'], ...extra };
    default:
      return { slot, realizationId, phase: 'declaration-only', status: 'metadata-only', generatedFiles: ['target.ts'], ...extra };
  }
}

export function resolveTargetBindings(
  selected: Readonly<Record<string, ModelRealizationEntry>>,
): readonly TargetBindingCapability[] {
  return Object.entries(selected)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slot, entry]) => describeDimensionBinding(slot, entry.id, entry.entrypoint));
}
