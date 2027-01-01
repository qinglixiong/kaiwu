/**
 * 资产事实位与区块标识的类型面（框架中立）。
 *
 * 事实槽（facts.ts）产出这些结构，区块（react/blocks.ts）消费它们；
 * 类型住在 model 层，视图层不定义结构，避免视图反向成为事实层的数据源。
 */
export type AssetKind = 'slot' | 'slot-card' | 'shell' | 'component' | 'theme' | 'contract';

export interface FactBadge { label: string; tone?: 'brand' | 'neutral' | 'muted' }

export interface FactIdentity {
  eyebrow?: string;
  title: string;
  oneLine?: string | undefined;
  badges: FactBadge[];
  markSvg?: string | undefined;
  /** 标题右侧的 ID 标识；只在技术层与折叠里露出，主标题保持人话。 */
  identifier?: string | undefined;
  /** 目录卡片等需要整块可点：标题成为链接，卡片本身不嵌套第二套结构。 */
  href?: string | undefined;
}

export interface SketchOccupant { label: string; focus: boolean }

/** 一个物理区域的骨架盒子：角色排布语义（inline/floating、走向、贴边）+ 本次落点里它承载谁。 */
export interface SketchRegion {
  id: string;
  label: string;
  /** 走向：竖条或横带。速写图按它摆格子，不按「这是侧栏」这类标签。 */
  axis: 'column' | 'row';
  /** 钉在哪一边：顶/底带钉边，竖条贴左，不钉边的横带随内容走。 */
  edge: 'top' | 'bottom' | 'left' | 'none';
  occupants: SketchOccupant[];
  present: boolean;
}

/** 一种落点：同一区域 + 同一形态 + 同一顺位，覆盖若干断点。 */
export interface PlacementStep {
  breakpoints: string[];
  breakpointLabel: string;
  regionId: string;
  regionLabel: string;
  /** 呈现形态不在声明里，运行时才定；这里只保留历史展示位上的可选文本。 */
  presentationLabel?: string;
  order?: number;
  humanLine: string;
  /** 该落点实际承载它的槽位（降级时为下游槽位）；标题用于说明"合并进谁"。 */
  carrierNote?: string | undefined;
  /** 覆盖示意图下的说明文字（外壳区域布局等没有具体落点时使用）。 */
  caption?: string | undefined;
  /** 这次落点里的区域占用，决定骨架画什么、谁被点亮。 */
  regions: SketchRegion[];
}

export interface PlacementFact {
  carrierId: string;
  carrierTitle: string;
  state: string;
  stateLabel: string;
  steps: PlacementStep[];
  note?: string;
}

export interface DistributionFact {
  total: number;
  sentence: string;
  slices: Array<{ state: string; label: string; count: number; carriers: string[]; carrierIds: string[] }>;
}

export interface UsageFact {
  heading: string;
  items: Array<{ label: string; note?: string }>;
  emptyNote?: string | undefined;
}

export interface ChainFact { label: string; from: string; to: string; modeLabel: string; humanLine: string }

export interface StatusChip { label: string; note?: string; declared?: boolean }

export type FactInline = string | { code: string };
/** 事实表格单元格：一段内联文本、等宽代码值、同一行片段拼接（parts）或按行堆叠（lines）。 */
export type FactCell = FactInline | { parts: FactCell[] } | { lines: FactCell[] };

export interface StateTableFact {
  heading: string;
  /** 首列（行名）的标题，默认"项目"。 */
  labelHeader?: string | undefined;
  columns: string[];
  rows: Array<{ label: string; cells: FactCell[] }>;
  emptyNote?: string;
  /** 长表收进折叠区，默认只露出人话结论。 */
  details?: boolean | undefined;
}

export interface DependencyFact { groups: Array<{ label: string; items: string[] }>; details?: boolean | undefined; heading?: string | undefined }

export interface ProvenanceFact {
  note?: string | undefined;
  rows: Array<{ label: string; value: FactCell }>;
  source?: string | undefined;
}

export interface SpecimenToken { name: string; label: string; group: string; light?: string; dark?: string }
export interface SpecimenGroup {
  id: string;
  label: string;
  tokens: SpecimenToken[];
  /** 这一组怎么看：色卡看两侧取值、字号看实际大小、间距看刻度……每组一句，不共用总说明。 */
  note?: string | undefined;
  subgroups?: Array<{ id: string; label: string; tokens: SpecimenToken[] }>;
}

export interface StateChipFact { heading: string; items: StatusChip[]; emptyNote?: string | undefined }
export interface SpecimensFact { groups: SpecimenGroup[]; modes: string[]; intro?: string | undefined; prompt?: string | undefined; tabs?: boolean | undefined }

/** 活样例：组件自己声明的视图，直接跑同一份组件代码，随代码变化。 */
export interface PreviewFact {
  heading: string;
  intro?: string | undefined;
  contrast?: string | undefined;
  views: Array<{ title: string; description?: string | undefined; href: string; ends: string[] }>;
}

/** 各类资产共有的事实位：身份、来源、缺口。 */
interface FactBase {
  id: string;
  identity: FactIdentity;
  provenance?: ProvenanceFact | undefined;
  gaps: string[];
}

/** 以下六个类型就是"该类资产必须提供哪些事实"。构造期缺字段直接类型报错，
 *  渲染期只按 kind 取用；新增一类资产时，先在这里登记它必须提供的事实。 */
export interface SlotFacts extends FactBase {
  kind: 'slot';
  distribution: DistributionFact;
  placements: PlacementFact[];
  chains: ChainFact[];
  usage: UsageFact;
}

export interface SlotCardFacts extends FactBase {
  kind: 'slot-card';
  distribution: DistributionFact;
}

export interface ShellFacts extends FactBase {
  kind: 'shell';
  placements: PlacementFact[];
  usage: UsageFact;
  table: StateTableFact;
  provenance: ProvenanceFact;
}

export interface ComponentFacts extends FactBase {
  kind: 'component';
  chips: StateChipFact;
  preview?: PreviewFact | undefined;
  dependencies: DependencyFact;
  provenance: ProvenanceFact;
}

export interface ThemeFacts extends FactBase {
  kind: 'theme';
  specimens: SpecimensFact;
  table: StateTableFact;
  provenance: ProvenanceFact;
}

export interface ContractFacts extends FactBase {
  kind: 'contract';
  chips: StateChipFact;
  dependencies: DependencyFact;
  usage: UsageFact;
  provenance: ProvenanceFact;
}

export type AssetFacts = SlotFacts | SlotCardFacts | ShellFacts | ComponentFacts | ThemeFacts | ContractFacts;

export type BlockId = 'identity' | 'distribution' | 'placements' | 'chains' | 'usage' | 'chips' | 'table' | 'dependencies' | 'specimens' | 'preview' | 'provenance' | 'gaps';
