/**
 * 模型注册表纯桥接层：把各能力包共址声明的 `realizations.json` 投影成现有 `platform/model` 的 PSM 节点与 implements 边。
 * 不另造节点结构、不存第二份实现清单；纯函数，零 node:* / 框架依赖。
 */
import { buildRealizationCatalog, resolveTargetConfig, assertTargetResolved } from '../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import type { ModelEdge, ModelGroup, ModelNode, ModelRef } from '../shared/index.ts';
import { implementationEdge, realizationNode } from '../shared/index.ts';

export {
  buildRealizationCatalog,
  resolveTargetConfig,
  assertTargetResolved,
};
export {
  CONTROLLED_DIR,
  CONTROLLED_FILE_MARKER,
  CONTROLLED_MANIFEST_REL_PATH,
  MODEL_CONTROLLED_MANIFEST_SCHEMA,
  TargetSwitchError,
  assertSafeControlledPath,
  createAppShapeCombinationChecker,
  createControlledManifest,
  parseControlledManifest,
  planTargetSwitch,
} from './switch.ts';
export type {
  ModelControlledManifest,
  ModelControlledManifestFile,
  PlanTargetSwitchInput,
  PlannedControlledFile,
  SwitchFailureCode,
  SwitchIssue,
  TargetSwitchPlan,
} from './switch.ts';
export type { ModelRealizationEntry, TargetConfig };

export interface RealizationGraphProjection {
  readonly nodes: readonly ModelNode<ModelRealizationEntry>[];
  readonly edges: readonly ModelEdge[];
}

const SLOT_KIND: Record<string, string> = {
  framework: 'FrameworkImplementation',
  renderMode: 'RenderModeImplementation',
  storage: 'StorageAdapter',
  deployTarget: 'DeploymentTarget',
  host: 'HostRuntime',
  client: 'ClientRuntime',
  shellAdapter: 'ShellAdapter',
  buildPreset: 'BuildPreset',
};

/** 把 `group/Kind/name` 形式的 implements 目标解析回 ModelRef（格式已在 Schema 层校验）。 */
export function parseSpecRefKey(key: string): ModelRef {
  const [group = '', kind = '', name = ''] = key.split('/');
  if (group !== 'frontend' && group !== 'backend' && group !== 'runtime' && group !== 'composition') {
    throw new Error(`Invalid specification group in ref key: ${key}`);
  }
  return { group, kind, name };
}

function safeRefName(input: string): string {
  const cleaned = input.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+/, '');
  return cleaned.length > 0 ? cleaned : 'realization';
}

/** 给能力包共址实现分配在 PSM 图中的唯一 ModelRef（group 跟随首个 implements 规范所属领域）。 */
export function realizationGraphRef(ownerPackage: string, entry: ModelRealizationEntry): ModelRef {
  const firstSpec = entry.implements[0];
  const group: ModelGroup = firstSpec ? parseSpecRefKey(firstSpec).group : 'runtime';
  const kind = SLOT_KIND[entry.slot] ?? 'ExternalRealization';
  return { group, kind, name: safeRefName(`${ownerPackage}-${entry.id}`) };
}

/**
 * 将能力包来源（ownerPackage + realizations 列表）投影为 PSM 节点与 implements 边。
 * 输出的节点与边符合 ModelRef 命名与跨层不变量，可直接与 `platform/model` 领域片段合成后跑 `validateModelGraph`。
 */
export function projectRealizationsToPsm(input: readonly { ownerPackage: string; entry: ModelRealizationEntry }[]): RealizationGraphProjection {
  const nodes: ModelNode<ModelRealizationEntry>[] = [];
  const edges: ModelEdge[] = [];
  for (const { ownerPackage, entry } of input) {
    const ref = realizationGraphRef(ownerPackage, entry);
    const node = realizationNode<ModelRealizationEntry>(
      {
        ref,
        status: entry.status,
        label: `${entry.slot}:${entry.id}`,
        summary: entry.summary,
        businessMeaning: `可按配置切换的实现：${entry.summary}`,
        useWhen: `当目标配置在 ${entry.slot} 维度选择 ${entry.id} 时使用`,
        source: { path: entry.entrypoint },
      },
      entry,
    );
    nodes.push(node);
    for (const specKey of entry.implements) {
      edges.push(implementationEdge(ref, parseSpecRefKey(specKey)));
    }
  }
  return { nodes, edges };
}
