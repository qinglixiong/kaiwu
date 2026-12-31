/**
 * 前端目标态规范模型类型（PIM / specification 层）与实现绑定模型类型（PSM / realization 层）。
 * 规范定义“任何符合平台最高标准的前端资产应当满足什么契约”，不从现有组件源码倒推；
 * 实现层只描述某个框架绑定、渲染器或壳适配器的真实落地状态。
 */
import type { JsonSchema, ModelStatus } from '../shared/index.ts';

/** W3C Design Tokens Format Module (DTCG) 标准 $type 分类。 */
export type DesignTokenType = 'color' | 'dimension' | 'fontFamily' | 'fontWeight' | 'duration' | 'typography' | 'shadow';

/** 语义设计令牌规范（PIM）：业务语义层颜色/间距/圆角/字体/动效，而不是某个具体色值。 */
export interface DesignTokenSpec {
  readonly tokenName: string;
  readonly tokenType: DesignTokenType;
  readonly semanticGroup: 'surface' | 'text' | 'border' | 'action' | 'feedback' | 'spacing' | 'radius' | 'typography' | 'motion';
  readonly modeSupport: readonly ('light' | 'dark')[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

export type ComponentCategory = 'action-input' | 'form-control' | 'selection' | 'navigation' | 'overlay-feedback' | 'data-display';

export interface EventContract {
  readonly name: string;
  readonly payloadSchema: JsonSchema;
  readonly description: string;
}

/** WAI-ARIA Authoring Practices Guide (APG) 交互契约。 */
export interface AriaPatternContract {
  readonly patternName: string;
  readonly role: string;
  readonly requiredAttributes: readonly string[];
  readonly keyboardInteractions: readonly string[];
}

/** 组件契约规范（PIM）：Props/Events JSON Schema、交互状态、ARIA 角色、结构部件与令牌依赖。 */
export interface ComponentSpec {
  readonly componentId: string;
  readonly title: string;
  readonly category: ComponentCategory;
  readonly propsSchema: JsonSchema;
  readonly events: readonly EventContract[];
  readonly states: readonly string[];
  readonly aria: AriaPatternContract;
  readonly parts: readonly string[];
  readonly tokenDependencies: readonly string[];
  readonly businessMeaning: string;
  readonly useWhen: string;
  readonly avoidWhen: string;
}

/** 主题规范（PIM）：品牌主题需覆盖的令牌族与明暗模式能力。 */
export interface ThemeSpec {
  readonly themeId: string;
  readonly supportedModes: readonly ('light' | 'dark')[];
  readonly coveredTokenGroups: readonly string[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 槽位规范（PIM）：外壳上的语义插槽（行业通用 shell slots 模式）。 */
export interface SlotSpec {
  readonly slotId: string;
  readonly group: 'global' | 'navigation' | 'content';
  readonly baseline: boolean;
  readonly order: number;
  readonly allowedContentKinds: readonly string[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 外壳布局规范（PIM）：一组语义槽位如何编排成应用骨架。 */
export interface ShellSpec {
  readonly shellId: string;
  readonly layoutParadigm: 'sidebar-console' | 'top-navigation';
  readonly slotIds: readonly string[];
  readonly responsiveStrategy: string;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 壳嵌入方式规范（PIM）：外壳如何嵌入宿主页面（原生 DOM / Web Component / iframe）。 */
export interface ShellEmbeddingSpec {
  readonly embeddingId: string;
  readonly isolationLevel: 'shared-dom' | 'shadow-dom' | 'sandboxed-browsing-context';
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/**
 * 页面模板规范（PIM）：一类业务页面的参考配方，不是装配契约。
 * 内容区由业务决定，平台固定不了，所以模板不声明外壳槽位、也不参与装配校验；
 * 区域怎么分、能插什么，唯一出处是 page-layout 分区声明。
 */
export interface PageTemplateSpec {
  readonly templateId: string;
  /** 参考配方：只有示范价值，任何一层都不得据此做装配判定。 */
  readonly role: 'reference-recipe';
  readonly pagePurpose: string;
  readonly requiredUiStates: readonly ['loading', 'empty', 'error', 'ready'];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 渲染框架能力规范（PIM）：一个框架作为平台渲染目标所具备的特性，不代表其平台适配器已完成。 */
export interface RenderFrameworkSpec {
  readonly frameworkId: string;
  readonly componentModel: string;
  readonly reactivityModel: 'fine-grained-signals' | 'virtual-dom-diff';
  readonly supportsServerRendering: boolean;
  readonly supportsPartialHydration: boolean;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/* ---------- PSM / realization 层模型 ---------- */

export interface ComponentBindingRealization {
  readonly componentId: string;
  readonly framework: string;
  readonly entryModule: string;
  readonly contractTestFile: string;
  readonly knownGaps: readonly string[];
  readonly status: ModelStatus;
}

export interface RendererRealization {
  readonly framework: string;
  readonly status: ModelStatus;
  readonly entryModule: string;
}

export interface ClientRuntimeRealization {
  readonly framework: string;
  readonly consoleEntry: string;
  readonly shellEntry: string;
  readonly status: ModelStatus;
}

export interface ShellAdapterRealization {
  readonly kind: string;
  readonly status: ModelStatus;
}

export interface ThemeRealization {
  readonly themePackage: string;
  readonly version: string;
  readonly status: ModelStatus;
}

export interface PageTemplateRealization {
  readonly templatePackage: string;
  readonly archetypeTemplateId: string;
  readonly knownGaps: readonly string[];
  readonly status: ModelStatus;
}

export interface ShellSlotDefinitionRealization {
  readonly slotId: string;
  readonly group: string;
  readonly baseline: boolean;
  readonly order: number;
  readonly status: ModelStatus;
}

export interface SemanticTokenRealization {
  readonly tokenName: string;
  readonly cssVariable: string;
  readonly tokenPackage: string;
  readonly status: ModelStatus;
}

export interface ShellLayoutPackageRealization {
  readonly layoutPackage: string;
  readonly shellId: string;
  readonly version: string;
  readonly status: ModelStatus;
}
