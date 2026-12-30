/**
 * 模型与配置工作台的知识分层与资产对位声明（纯数据 + 纯函数，零 React、零 node 依赖）：
 * - 7 层业界通用顺序覆盖全部模型规范 kind；测试硬校验每个规范节点恰好归入一处；
 * - 规范 → 资产详情参数 / 活样例预览资产的映射集中在此声明，不编造不存在的资产 id（测试对照真实投影校验）；
 * - 选中状态全部由 URL 参数决定，视图与服务端装载共用同一份解析函数。
 */
import type { LiveModelOverview, LiveModelSpecCard } from '../../model/live-model-overview.ts';
import type { PreviewDimension } from './models-switch-preview.ts';

export type PreviewDimensionKey = PreviewDimension;

export interface ModelKindGroup {
  readonly id: string;
  readonly label: string;
  readonly kinds: readonly string[];
  /** 子分组最相关的配置试算维度。 */
  readonly switchDimensions?: readonly PreviewDimensionKey[];
}

export interface ModelLayerDef {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly kindGroups: readonly ModelKindGroup[];
}

/** 按「做产品的认知顺序」组织的 7 层（替代按代码目录 frontend/backend/runtime 分组）。 */
export const MODEL_LAYERS: readonly ModelLayerDef[] = Object.freeze([
  {
    id: 'archetype',
    label: '项目形态',
    summary: '先定你要做哪种软件：全栈网站、静态官网、纯前端工具、边缘 API、命令行还是组件库。',
    kindGroups: [{ id: 'archetype', label: '项目原型', kinds: ['ProjectArchetype'], switchDimensions: ['renderMode', 'deployTarget', 'host'] }],
  },
  {
    id: 'foundations',
    label: '外观与主题',
    summary: '界面的颜色、字号、圆角等设计令牌与整套浅色/深色皮肤；换外观不动业务逻辑。',
    kindGroups: [
      { id: 'tokens', label: '设计令牌', kinds: ['DesignToken'] },
      { id: 'theme', label: '主题皮肤', kinds: ['Theme'] },
    ],
  },
  {
    id: 'components',
    label: '基础组件',
    summary: '按钮、输入框、下拉框、表格等可复用积木；同一规范可同时要求 React 与 Vue 薄绑定。',
    kindGroups: [{ id: 'component', label: '界面组件', kinds: ['Component'], switchDimensions: ['framework'] }],
  },
  {
    id: 'layout',
    label: '页面与外壳',
    summary: '应用最外层骨架、12 个语义槽位、页面模板与嵌入方式；决定信息摆在哪里。',
    kindGroups: [
      { id: 'shell', label: '应用外壳', kinds: ['Shell'], switchDimensions: ['renderMode'] },
      { id: 'slot', label: '外壳槽位', kinds: ['ShellSlot'] },
      { id: 'template', label: '页面模板', kinds: ['PageTemplate'] },
      { id: 'embedding', label: '壳嵌入方式', kinds: ['ShellEmbedding'], switchDimensions: ['host'] },
    ],
  },
  {
    id: 'data-api',
    label: '数据与接口',
    summary: '界面背后的数据怎么存、接口与事件怎么定、谁能访问、外部服务怎么接。',
    kindGroups: [
      { id: 'storage', label: '数据怎么存', kinds: ['StoragePort', 'DataEntity', 'Migration'], switchDimensions: ['storage'] },
      { id: 'api-event', label: '接口、事件与流程', kinds: ['ApiOperation', 'EventContract', 'WorkflowStateMachine'] },
      { id: 'authz-external', label: '权限与外部连接', kinds: ['AuthzPolicy', 'ExternalPort'] },
    ],
  },
  {
    id: 'runtime',
    label: '渲染与运行',
    summary: '用 React 还是 Vue、页面在服务端还是浏览器画、进程以什么形态运行。',
    kindGroups: [
      { id: 'framework', label: '前端框架', kinds: ['RenderFramework'], switchDimensions: ['framework'] },
      { id: 'pipeline', label: '页面渲染方式', kinds: ['RenderPipeline'], switchDimensions: ['renderMode'] },
      { id: 'topology', label: '运行进程形态', kinds: ['RuntimeTopology'], switchDimensions: ['host', 'renderMode'] },
    ],
  },
  {
    id: 'delivery',
    label: '网络与部署',
    summary: '只有本机能访问还是开放公网、最终发布到边缘节点、云服务器还是静态托管。',
    kindGroups: [
      { id: 'network', label: '网络暴露范围', kinds: ['NetworkExposure'] },
      { id: 'deploy', label: '部署目标环境', kinds: ['DeploymentTargetSpec'], switchDimensions: ['deployTarget'] },
    ],
  },
]);

export type ModelStateFilter = 'all' | 'ready' | 'missing';

export interface ResolvedModelSelection {
  readonly layer: ModelLayerDef;
  /** 当前选中的子分组；null 表示「全部」（默认），展示本层全部规范。 */
  readonly kindGroup: ModelKindGroup | null;
  readonly stateFilter: ModelStateFilter;
  /** 当前层（及子分组、状态筛选后）展示的规范卡片。 */
  readonly visibleCards: readonly LiveModelSpecCard[];
  readonly layerAllCards: readonly LiveModelSpecCard[];
  readonly selectedCard: LiveModelSpecCard;
  readonly layerReadyCount: number;
  readonly scopeTotalCount: number;
  readonly scopeReadyCount: number;
}

/** 剥掉「组件规范 · 」「语义令牌 · 」等重复前缀，只留面向人的核心名称。 */
export function cleanSpecLabel(label: string): string {
  return label.replace(/^[^·]{1,14}(?:规范|实现)\s*·\s*/, '').replace(/^语义令牌\s*·\s*/, '').trim() || label;
}

function allLayerCards(overview: LiveModelOverview, layer: ModelLayerDef): LiveModelSpecCard[] {
  const wantedKinds = new Set(layer.kindGroups.flatMap((g) => g.kinds));
  const byKey = new Map<string, LiveModelSpecCard>();
  for (const section of overview.kindSections) {
    if (!wantedKinds.has(section.kind)) continue;
    for (const card of section.cards) byKey.set(`${card.kind}/${card.name}`, card);
  }
  return [...byKey.values()];
}

function groupCards(cards: readonly LiveModelSpecCard[], group: ModelKindGroup): LiveModelSpecCard[] {
  const kinds = new Set(group.kinds);
  return cards.filter((c) => kinds.has(c.kind));
}

export function modelSpecKey(card: Pick<LiveModelSpecCard, 'kind' | 'name'>): string {
  return `${card.kind}/${card.name}`;
}

/** 按 URL 参数解析当前选中项；参数缺失或越界时稳定回落到合法第一项，不返回空选中。 */
export function resolveModelSelection(overview: LiveModelOverview, params: Readonly<Record<string, string>>): ResolvedModelSelection {
  const layer = MODEL_LAYERS.find((l) => l.id === params['mLayer']) ?? MODEL_LAYERS[0]!;
  const layerAll = allLayerCards(overview, layer);
  const requestedKind = params['mKind'] ?? '';
  const kindGroup = requestedKind === '' || requestedKind === 'all'
    ? null
    : layer.kindGroups.find((g) => g.id === requestedKind) ?? null;

  const rawFilter = params['mState'];
  const stateFilter: ModelStateFilter = rawFilter === 'ready' || rawFilter === 'missing' ? rawFilter : 'all';
  const scoped = kindGroup ? groupCards(layerAll, kindGroup) : layerAll;
  const filtered = scoped.filter((c) => stateFilter === 'all' || (stateFilter === 'ready' ? c.state === 'ready' : c.state !== 'ready'));
  const candidates = filtered.length > 0 ? filtered : scoped;
  const selectedCard = candidates.find((c) => modelSpecKey(c) === params['mSpec']) ?? candidates[0]!;
  const readyInLayer = layerAll.filter((c) => c.state === 'ready').length;

  return {
    layer,
    kindGroup,
    stateFilter,
    visibleCards: candidates,
    layerAllCards: layerAll,
    selectedCard,
    layerReadyCount: readyInLayer,
    scopeTotalCount: scoped.length,
    scopeReadyCount: scoped.filter((c) => c.state === 'ready').length,
  };
}

export interface SpecAssetTarget {
  /** 资产中心详情页 URL 参数（传给 `linksHref` 的 `params`）；无对应详情页时可缺省。 */
  readonly detailParams?: Readonly<Record<string, string>>;
  /** 工作台画布 iframe 预览用的 showcase 资产 id（来自 `ctx.showcase`）。 */
  readonly previewAsset?: string;
  /** 右侧 Inspector 上「打开资产详情」的按钮文案。 */
  readonly detailLabel: string;
}

/**
 * 规范 → 资产详情/活样例的显式映射（只写有对应真实资产的项；未建资产的不硬凑链接）。
 * 组件、槽位 id 与模型 name 一一对应；外壳去掉 `-shell` 后缀对应外壳 id；列表页对应 `template-list`。
 */
export function specAssetTarget(card: Pick<LiveModelSpecCard, 'kind' | 'name'>, firstThemeId?: string): SpecAssetTarget | null {
  switch (card.kind) {
    case 'Component':
      return { detailParams: { component: card.name }, previewAsset: card.name, detailLabel: '打开组件详情与活样例' };
    case 'DesignToken':
      return firstThemeId
        ? { detailParams: { 'theme-id': firstThemeId }, previewAsset: 'console', detailLabel: '打开主题令牌详情' }
        : { previewAsset: 'console', detailLabel: '' };
    case 'Shell': {
      const shellId = card.name.replace(/-shell$/, '');
      return { detailParams: { asset: shellId }, previewAsset: shellId, detailLabel: '打开外壳多端活样例' };
    }
    case 'ShellSlot':
      // 槽位没有独立 iframe 故事，用 Console 外壳骨架展示它的实际承载位置，详情链接到槽位详情页。
      return { detailParams: { slot: card.name }, previewAsset: 'console', detailLabel: '打开槽位详情' };
    case 'Theme':
      return firstThemeId
        ? { detailParams: { 'theme-id': firstThemeId }, previewAsset: 'console', detailLabel: '打开主题令牌详情' }
        : { previewAsset: 'console', detailLabel: '' };
    case 'PageTemplate':
      if (card.name === 'list-page') {
        return { detailParams: { asset: 'template-list' }, previewAsset: 'template-list', detailLabel: '打开列表页模板活样例' };
      }
      return null;
    default:
      return null;
  }
}

export interface AssetModelIdentity {
  readonly layerId: string;
  readonly layerLabel: string;
  readonly specKey: string;
  readonly label: string;
  readonly businessMeaning: string;
  readonly state: 'ready' | 'missing';
  readonly availableCount: number;
  readonly reservedCount: number;
  /** 跳回模型工作台对应规范的参数。 */
  readonly hrefParams: Readonly<Record<string, string>>;
}

/** 反向查询：从资产详情页参数找出它对应的模型规范（供「模型身份卡」展示）。 */
export function findAssetModelIdentity(
  overview: LiveModelOverview,
  pageKind: string,
  assetParams: Readonly<Record<string, string>>,
): AssetModelIdentity | null {
  let matcher: (card: LiveModelSpecCard) => boolean;
  if (pageKind === 'component' && assetParams['component']) {
    const id = assetParams['component']!;
    matcher = (c) => c.kind === 'Component' && c.name === id;
  } else if (pageKind === 'slot' && assetParams['slot']) {
    const id = assetParams['slot']!;
    matcher = (c) => c.kind === 'ShellSlot' && c.name === id;
  } else if (pageKind === 'theme') {
    matcher = (c) => c.kind === 'Theme';
  } else if (pageKind === 'workbench') {
    const assetId = assetParams['asset'] ?? '';
    matcher = (c) => (c.kind === 'Shell' && c.name.replace(/-shell$/, '') === assetId)
      || (c.kind === 'PageTemplate' && assetId === 'template-list' && c.name === 'list-page')
      || (c.kind === 'Component' && c.name === assetId);
  } else {
    return null;
  }
  for (const layer of MODEL_LAYERS) {
    const found = allLayerCards(overview, layer).find(matcher);
    if (found) {
      return {
        layerId: layer.id,
        layerLabel: layer.label,
        specKey: modelSpecKey(found),
        label: cleanSpecLabel(found.label),
        businessMeaning: found.businessMeaning,
        state: found.state,
        availableCount: found.availableCount,
        reservedCount: found.reservedCount,
        hrefParams: { view: 'models', mLayer: layer.id, mSpec: modelSpecKey(found) },
      };
    }
  }
  return null;
}
