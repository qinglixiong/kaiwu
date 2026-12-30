/**
 * 平台目标态模型层的元模型类型（Metamodel Types）。
 *
 * 本文件只放跨领域共享的类型契约，不依赖 React / Vue / DOM / Node 专有 API。
 * 所有具体领域模型（frontend / backend / runtime / composition）都通过这些类型挂进同一张模型关系图。
 */

export const MODEL_GROUPS = ['frontend', 'backend', 'runtime', 'composition'] as const;
export type ModelGroup = (typeof MODEL_GROUPS)[number];

/** 与仓库五张登记表一致的实现状态：可用 / 位置已留但实现未到。 */
export const MODEL_STATUSES = ['available', 'reserved'] as const;
export type ModelStatus = (typeof MODEL_STATUSES)[number];

/** 领域在模型关系图里的归属分组，必须与一级领域目录一一对应。 */
export const MODEL_DOMAIN_NAMESPACES: Readonly<Record<ModelGroup, string>> = {
  frontend: 'platform/model/frontend',
  backend: 'platform/model/backend',
  runtime: 'platform/model/runtime',
  composition: 'platform/model/composition',
};

/** 跨模型引用的唯一标识：领域分组 + 模型种类（PascalCase）+ 实例名。 */
export interface ModelRef {
  readonly group: ModelGroup;
  readonly kind: string;
  readonly name: string;
}

/** 模型事实的来源指针：仓库相对路径 + 可选的导出名或 JSON Pointer，指向唯一事实源而非抄一份副本。 */
export interface SourceRef {
  readonly path: string;
  readonly selector?: string;
}

/** 所有领域模型节点共享的元信息；`summary` 只写结构性大白话解释，不写"当前是否可用"之类状态断言。 */
export interface ModelMeta {
  readonly ref: ModelRef;
  readonly status: ModelStatus;
  readonly label: string;
  readonly summary: string;
  readonly source: SourceRef;
}

/** 模型之间只允许这七种语义关系；标量事实放模型字段，跨模型对象连接走 ModelEdge。 */
export const RELATION_KINDS = [
  'composes',
  'binds',
  'implements',
  'requires',
  'rendersWith',
  'deploysTo',
  'storesIn',
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

/** 有向关系边：from --(relation)--> to。 */
export interface ModelEdge {
  readonly from: ModelRef;
  readonly to: ModelRef;
  readonly relation: RelationKind;
}

export interface ModelNode<TModel = unknown> {
  readonly meta: ModelMeta;
  readonly model: TModel;
}

/** 单个领域投影出来的模型片段；各领域独立构建、独立验证内部闭环，最后合并成全平台关系图。 */
export interface ModelFragment {
  readonly group: ModelGroup;
  readonly nodes: readonly ModelNode[];
  readonly edges: readonly ModelEdge[];
}

export interface ModelGraph {
  readonly nodes: readonly ModelNode[];
  readonly edges: readonly ModelEdge[];
}

/** 关系契约：声明每种关系允许从哪些领域出发、指向哪些领域，结构本身约束模型连接不串味。 */
export interface RelationContract {
  readonly sourceGroups: readonly ModelGroup[];
  readonly targetGroups: readonly ModelGroup[];
  readonly description: string;
}

export const RELATION_CONTRACTS: Readonly<Record<RelationKind, RelationContract>> = {
  composes: {
    sourceGroups: ['frontend', 'backend', 'runtime', 'composition'],
    targetGroups: ['frontend', 'backend', 'runtime', 'composition'],
    description: '由若干子模型组合而成（页面由组件组成、应用形态由运行位置与框架组成）',
  },
  binds: {
    sourceGroups: ['frontend', 'backend', 'runtime', 'composition'],
    targetGroups: ['frontend', 'backend', 'runtime'],
    description: '无头核心或契约绑定到某个具体框架/运行时适配（允许指向 reserved 绑定槽位）',
  },
  implements: {
    sourceGroups: ['backend', 'frontend', 'runtime'],
    targetGroups: ['backend', 'frontend', 'runtime'],
    description: '具体适配器或框架绑定实现了某个端口契约模型',
  },
  requires: {
    sourceGroups: ['frontend', 'backend', 'runtime', 'composition'],
    targetGroups: ['frontend', 'backend', 'runtime', 'composition'],
    description: '运行所必需的依赖；available 节点 requires 一个 reserved 节点属于结构冲突',
  },
  rendersWith: {
    sourceGroups: ['frontend', 'runtime', 'composition'],
    targetGroups: ['frontend', 'runtime'],
    description: '宿主或组合形态使用哪个渲染框架、客户端运行时或渲染时机',
  },
  deploysTo: {
    sourceGroups: ['runtime', 'composition'],
    targetGroups: ['runtime'],
    description: '某个部署组合落到哪个部署目标（DeploymentTarget）',
  },
  storesIn: {
    sourceGroups: ['backend', 'composition'],
    targetGroups: ['backend'],
    description: '数据持久化落在哪个存储适配器（StorageAdapter）',
  },
};

export type DiagnosticSeverity = 'error' | 'warning';

/** 图校验或组合推导给出的结构化诊断：代码稳定，便于机器判读与界面人话展示。 */
export interface ModelDiagnostic {
  readonly code: string;
  readonly severity: DiagnosticSeverity;
  readonly message: string;
  readonly ref?: ModelRef;
  readonly related?: readonly ModelRef[];
}
