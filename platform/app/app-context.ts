/**
 * 运行时上下文工厂（ADR-20261230 D6）：给「没有控制台数据源」的应用提供一份可用的 `AppContext`。
 *
 * `context.ts` 的 `loadAppContext` 会读工作区、Studio 草稿、资产目录与投影——那是控制台的装配；
 * 产品应用只需要外壳能渲染、页面能取数，不该被这些数据源绑住。本文件提供同一份 `AppContext` 形态，
 * 默认值都是空声明，产品按需覆盖（品牌、资源根、静态状态索引），不 import 任何业务模块。
 */
import type { AppCatalogEntry, AppContext, AppProfile, RenderMode } from './types.ts';
import type { AssetProjection, BrandProjection } from './showcase/model/projection.ts';
import type { CategoryCatalog } from './showcase/model/category-model.ts';
import type { LearningJourney } from '../model/learning-journey.ts';
import type { LiveModelOverview } from '../model/live-model-overview.ts';
import type { ModelGraph } from '../model/shared/index.ts';
import type { ModelRealizationEntry } from '../public/contracts/model-system/src/index.ts';
import type { LayoutCarriage } from './layout-carriage.ts';
import type { TemplateInstance } from '../public/contracts/template-instance/src/index.ts';
import type { ShowcaseCatalogView } from './showcase/index.ts';

/** 产品品牌的最小声明：外壳标题、标记图标与来源都来自这里，不读平台品牌文件。 */
export interface BrandSeed {
  id?: string;
  name: string;
  internationalName?: string;
  fullName?: string;
  markIconId?: string;
  homeRoute?: string;
  railTitle?: string;
  projectSwitcherLabel?: string;
  source?: string;
}

export interface AppContextSeed {
  /** 应用形态声明：static / ssr / csr。 */
  renderMode: RenderMode;
  brand?: BrandSeed;
  workspace?: AppContext['workspace'];
  profiles?: readonly AppProfile[];
  catalog?: readonly AppCatalogEntry[];
  showcase?: readonly ShowcaseCatalogView[];
  projection?: AssetProjection;
  templateInstances?: readonly TemplateInstance[];
  templateErrors?: readonly string[];
  learningJourney?: LearningJourney;
  liveModelOverview?: LiveModelOverview;
  modelGraph?: ModelGraph;
  modelRealizations?: readonly ModelRealizationEntry[];
  layoutCarriage?: LayoutCarriage;
  categoryCatalog?: CategoryCatalog;
  staticStates?: ReadonlyMap<string, string>;
  staticPreviews?: ReadonlyMap<string, string>;
  resourcesRoot?: string;
  generatedAt?: string;
}

export function brandProjection(seed: BrandSeed): BrandProjection {
  const name = seed.name;
  return {
    id: seed.id ?? name,
    name,
    internationalName: seed.internationalName ?? name,
    fullName: seed.fullName ?? name,
    markIconId: seed.markIconId ?? 'home',
    ...(seed.homeRoute === undefined ? {} : { homeRoute: seed.homeRoute }),
    ...(seed.railTitle === undefined ? {} : { railTitle: seed.railTitle }),
    ...(seed.projectSwitcherLabel === undefined ? {} : { projectSwitcherLabel: seed.projectSwitcherLabel }),
    source: seed.source ?? 'runtime',
  };
}

/** 空投影：没有声明资产中心时，外壳与页面仍可渲染，不伪造任何资产内容。 */
export function emptyProjection(brand: BrandProjection): AssetProjection {
  return { brand, slots: [], shells: [], components: [], pageTemplates: [], themes: [], contracts: [], pageRequirements: [] };
}

/** 空教学主线：产品应用没有平台模型图，给空声明而不是编内容。 */
const EMPTY_LEARNING_JOURNEY: LearningJourney = { title: '', subtitle: '', stages: [] };
/** 空活模型投影：非平台宿主（如独立产品壳）没有平台模型图时给空声明，不伪造模型。 */
const EMPTY_LIVE_MODEL_OVERVIEW: LiveModelOverview = {
  title: '', subtitle: '',
  counts: { specificationNodes: 0, realizationNodes: 0, availableRealizations: 0, reservedRealizations: 0, readySpecs: 0, totalSpecs: 0, planItemCount: 0 },
  kindSections: [], presets: [], plan: [],
};

export function createAppContext(seed: AppContextSeed): AppContext {
  const projection = seed.projection ?? emptyProjection(brandProjection(seed.brand ?? { name: 'Kaiwu 应用' }));
  return {
    generatedAt: seed.generatedAt ?? new Date().toISOString(),
    mode: 'local',
    renderMode: seed.renderMode,
    ...(seed.staticStates === undefined ? {} : { staticStates: seed.staticStates }),
    ...(seed.staticPreviews === undefined ? {} : { staticPreviews: seed.staticPreviews }),
    ...(seed.resourcesRoot === undefined ? {} : { resourcesRoot: seed.resourcesRoot }),
    workspace: seed.workspace ?? null,
    profiles: [...(seed.profiles ?? [])],
    catalog: [...(seed.catalog ?? [])],
    showcase: [...(seed.showcase ?? [])],
    projection,
    templateInstances: seed.templateInstances ?? [],
    templateErrors: seed.templateErrors ?? [],
    learningJourney: seed.learningJourney ?? EMPTY_LEARNING_JOURNEY,
    liveModelOverview: seed.liveModelOverview ?? EMPTY_LIVE_MODEL_OVERVIEW,
    ...(seed.modelGraph === undefined ? {} : { modelGraph: seed.modelGraph }),
    ...(seed.modelRealizations === undefined ? {} : { modelRealizations: seed.modelRealizations }),
    ...(seed.layoutCarriage === undefined ? {} : { layoutCarriage: seed.layoutCarriage }),
    categoryCatalog: seed.categoryCatalog ?? { schema: 'kaiwu.category-catalog/1', categories: [] },
    studioDrafts: [],
    pendingStudioDrafts: [],
    tasks: { running: 0, failed: 0, pendingConfirmations: 0 },
    runtime: { connection: 'offline' },
    sync: { state: 'offline' },
    health: { state: 'healthy' },
  };
}
