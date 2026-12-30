/**
 * 产品意图与工程组合规范模型类型（PIM / specification 层）及工程模板实现模型（PSM / realization 层）。
 * AppIntent 只关心用户能理解的业务维度（给谁用、几个人同时写、要不要被搜索收录、开不开公网、放自己服务器还是云上）；
 * CompositionSolution 由约束求解引擎产出，Web 与非 Web（CLI/库）采用可判别联合类型，结构上不可能出现 CLI 带 renderMode 的脏状态。
 */
export type DeliveryForm = 'fullstack-web' | 'static-web' | 'client-web' | 'api-service' | 'cli-tool' | 'library';
export type UsageScope = 'personal-local' | 'team-internal' | 'public-service';

/** 应用业务意图（用户输入层契约）：不懂代码的人也能逐项回答的问题。 */
export interface AppIntent {
  readonly intentId: string;
  readonly deliveryForm: DeliveryForm;
  readonly usageScope: UsageScope;
  readonly concurrentWriters: 'single' | 'multiple';
  readonly seoRequired: boolean;
  readonly offlineNeed: 'none' | 'offline-tolerant' | 'offline-first';
  readonly publicAccess: boolean;
  readonly hostingPreference: 'agnostic' | 'user-device' | 'self-hosted-server' | 'cloud-provider';
  readonly preferredRenderer?: 'react' | 'vue';
}

/** 项目原型规范（PIM）：一类完整应用形态的目标定义，不等同于某个模板目录。 */
export interface ProjectArchetypeSpec {
  readonly archetypeId: string;
  readonly title: string;
  readonly deliveryForms: readonly DeliveryForm[];
  readonly needsBackend: boolean;
  readonly needsLongRunningServer: boolean;
  readonly defaultStoragePortId: string | null;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

export interface SelectionBase {
  readonly archetypeId: string;
  readonly topologyId: string;
}

export interface WebCompositionSelection extends SelectionBase {
  readonly kind: 'web';
  readonly renderer: string;
  readonly renderPipelineId: string;
  readonly networkExposureId: string;
  readonly storagePortId: string;
  readonly deploymentTargetId?: string;
  readonly profileRealizationId?: string;
}

export interface NonWebCompositionSelection extends SelectionBase {
  readonly kind: 'cli' | 'library';
  readonly buildPresetId: string;
}

export interface ServiceCompositionSelection extends SelectionBase {
  readonly kind: 'service';
  readonly networkExposureId: string;
  readonly storagePortId: string;
  readonly deploymentTargetId?: string;
}

export type CompositionSelection = WebCompositionSelection | ServiceCompositionSelection | NonWebCompositionSelection;

export interface CompositionDiagnostic {
  readonly code: string;
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
}

/** 规范选型已确定、但代码实现层尚未就绪的差距项（代码向模型靠拢的任务来源）。 */
export interface ImplementationGap {
  readonly kind: string;
  readonly targetId: string;
  readonly reason: string;
}

export interface CompositionSolution {
  readonly ok: boolean;
  readonly intent: AppIntent;
  readonly selection?: CompositionSelection;
  readonly reasons: readonly string[];
  readonly warnings: readonly string[];
  readonly implementationGaps: readonly ImplementationGap[];
  readonly diagnostics: readonly CompositionDiagnostic[];
}

/* ---------- PSM / realization 层 ---------- */

export interface ProfileRealization {
  readonly profileId: string;
  readonly version: string;
  readonly archetypeId: string;
  readonly templateDir: string;
  readonly status: 'available' | 'reserved';
}

export interface BuildPresetRealization {
  readonly presetId: string;
  readonly version: string;
  readonly status: 'available' | 'reserved';
}
