/** 前端领域模型契约与投影输入类型（纯类型，无框架/DOM/fs 依赖）。 */
import type { ModelStatus, SourceRef } from '../shared/index.ts';

export interface PackageManifestBase {
  readonly dirName: string;
  readonly relDir: string;
  readonly manifestPath: string;
  readonly capability: string;
  readonly title: string;
  readonly kind: string;
  readonly version: string;
  readonly maturity: string | null;
  readonly contractSurface: string | null;
  readonly publicSurface: readonly string[];
  readonly dependencies: readonly string[];
}

export interface BindingSlotFact {
  readonly framework: string;
  readonly status: ModelStatus;
  readonly relPath: string;
}

export interface ComponentInput {
  readonly base: PackageManifestBase;
  readonly bindings: readonly BindingSlotFact[];
}

export interface ShellSlotInput {
  readonly id: string;
  readonly group: string;
  readonly label: string;
  readonly baseline: boolean;
  readonly order: number;
}

export interface LayoutInput {
  readonly base: PackageManifestBase;
  readonly adapter: string;
  readonly slotStates: Readonly<Record<string, string>>;
  readonly regionIds: readonly string[];
  readonly features: readonly string[];
  readonly bindings: readonly BindingSlotFact[];
  readonly navPresentation: string | null;
  readonly navLocalState: string | null;
}

export interface PageTemplateInput {
  readonly base: PackageManifestBase;
  readonly templateType: string;
  readonly regions: readonly { readonly id: string; readonly label: string }[];
  readonly states: readonly string[];
}

export interface TokenInput {
  readonly base: PackageManifestBase;
  readonly tokenPrefix: string;
  readonly tokenCount: number;
}

export interface ThemeInput {
  readonly base: PackageManifestBase;
  readonly schemes: readonly { readonly scheme: string; readonly overrideCount: number }[];
}

export interface IconSetInput {
  readonly base: PackageManifestBase;
  readonly iconCount: number;
}

export interface PackageInput {
  readonly base: PackageManifestBase;
}

export interface RegistryEntryInput {
  readonly id: string;
  readonly status: ModelStatus;
  readonly source: SourceRef;
  readonly facts: Readonly<Record<string, unknown>>;
}

/** D2 纯投影的全部输入；由 load.ts 从真实文件与登记表读取后注入。 */
export interface FrontendSourceData {
  readonly tokens: readonly TokenInput[];
  readonly themes: readonly ThemeInput[];
  readonly components: readonly ComponentInput[];
  readonly primitives: readonly PackageInput[];
  readonly viewPackages: readonly PackageInput[];
  readonly layouts: readonly LayoutInput[];
  readonly templates: readonly PageTemplateInput[];
  readonly iconSets: readonly IconSetInput[];
  readonly slots: readonly ShellSlotInput[];
  readonly shellAdapters: readonly RegistryEntryInput[];
  readonly renderers: readonly RegistryEntryInput[];
  readonly clientRuntimes: readonly RegistryEntryInput[];
  readonly renderModes: readonly RegistryEntryInput[];
}

export interface DesignTokenModel {
  readonly tokenSetId: string;
  readonly version: string;
  readonly tokenPrefix: string;
  readonly tokenCount: number;
}

export interface ThemeModel {
  readonly themeId: string;
  readonly version: string;
  readonly schemes: readonly { readonly scheme: string; readonly overrideCount: number }[];
}

export interface ComponentModel {
  readonly componentId: string;
  readonly version: string;
  readonly contractSurface: string | null;
  readonly publicSurface: readonly string[];
  readonly dependencies: readonly string[];
  readonly maturity: string | null;
  readonly bindings: readonly { readonly framework: string; readonly status: ModelStatus; readonly path: string }[];
}

export interface ComponentBindingModel {
  readonly componentId: string;
  readonly framework: string;
  readonly entry: string;
}

export interface ShellSlotModel {
  readonly slotId: string;
  readonly group: string;
  readonly baseline: boolean;
  readonly order: number;
}

export interface ShellModel {
  readonly layoutId: string;
  readonly version: string;
  readonly adapter: string;
  readonly slotStates: Readonly<Record<string, string>>;
  readonly regionIds: readonly string[];
  readonly features: readonly string[];
  readonly bindings: readonly { readonly framework: string; readonly status: ModelStatus; readonly path: string }[];
}

export interface NavigationModel {
  readonly layoutId: string;
  readonly presentation: string | null;
  readonly localState: string | null;
}

export interface PageTemplateModel {
  readonly templateId: string;
  readonly version: string;
  readonly templateType: string;
  readonly regions: readonly { readonly id: string; readonly label: string }[];
  readonly states: readonly string[];
}

export interface IconSetModel {
  readonly iconSetId: string;
  readonly version: string;
  readonly iconCount: number;
}

export interface PrimitiveModel {
  readonly primitiveId: string;
  readonly version: string;
  readonly dependencies: readonly string[];
}

export interface ViewPackageModel {
  readonly packageId: string;
  readonly version: string;
  readonly role: 'translator' | 'view-runtime';
  readonly publicSurface: readonly string[];
}

export interface RegistryModel {
  readonly registryId: string;
  readonly facts: Readonly<Record<string, unknown>>;
}
