/**
 * 活模型总览投影（LiveModelOverview）：从真实模型图（PIM 规范 + PSM 实现）、合规报告（Conformance）与预设选型求解结果，
 * 投影出小白友好的纯数据视图模型。零 node 依赖、零运行时 import，既能在服务端预计算，也能在任何纯渲染环境消费。
 */
import type { ModelGraph } from './shared/index.ts';
import type { ConformanceReport } from './engine/types.ts';

export interface LiveModelRealizationChip {
  readonly refKey: string;
  readonly name: string;
  readonly label: string;
  readonly status: string;
}

export interface LiveModelSpecCard {
  readonly refKey: string;
  readonly group: string;
  readonly kind: string;
  readonly name: string;
  readonly label: string;
  readonly summary: string;
  readonly businessMeaning: string;
  readonly useWhen: string;
  /** ready = 已有至少 1 个 available 实现；missing = 暂无可用实现（已进入整改 Plan）。 */
  readonly state: 'ready' | 'missing';
  readonly availableCount: number;
  readonly reservedCount: number;
  readonly realizations: readonly LiveModelRealizationChip[];
}

export interface LiveModelKindSection {
  readonly group: string;
  readonly groupTitle: string;
  readonly kind: string;
  readonly kindTitle: string;
  readonly teaching: string;
  readonly specTotal: number;
  readonly readySpecs: number;
  readonly cards: readonly LiveModelSpecCard[];
}

export interface LiveModelPresetRow {
  readonly presetId: string;
  readonly question: string;
  readonly businessProfile: string;
  readonly ok: boolean;
  readonly chosenSummary: string;
  readonly reasons: readonly string[];
  readonly warnings: readonly string[];
  readonly planTitles: readonly string[];
}

export interface LiveModelPlanEntry {
  readonly id: string;
  readonly priority: string;
  readonly actionKind: string;
  readonly targetLabel: string;
  readonly title: string;
  readonly why: string;
}

export interface LiveModelOverview {
  readonly title: string;
  readonly subtitle: string;
  readonly counts: {
    readonly specificationNodes: number;
    readonly realizationNodes: number;
    readonly availableRealizations: number;
    readonly reservedRealizations: number;
    readonly readySpecs: number;
    readonly totalSpecs: number;
    readonly planItemCount: number;
  };
  readonly kindSections: readonly LiveModelKindSection[];
  readonly presets: readonly LiveModelPresetRow[];
  readonly plan: readonly LiveModelPlanEntry[];
}

/** 组合求解结果的最小结构契约（在本地声明避免模型投影模块依赖被运行时闭包排除的 composition 目录）。 */
export interface LiveModelSolutionInput {
  readonly ok: boolean;
  readonly selection?: {
    readonly kind: string;
    readonly archetypeId?: string;
    readonly topologyId?: string;
    readonly renderer?: string;
    readonly renderPipelineId?: string;
    readonly storagePortId?: string;
    readonly buildPresetId?: string;
  };
  readonly reasons: readonly string[];
  readonly warnings: readonly string[];
  readonly plan: readonly { readonly title: string }[];
}

export interface LiveModelPresetInput {
  readonly presetId: string;
  readonly question: string;
  readonly businessProfile: string;
  readonly solution: LiveModelSolutionInput;
}

export interface ProjectLiveModelOverviewInput {
  readonly graph: ModelGraph;
  readonly conformance: ConformanceReport;
  readonly presets: readonly LiveModelPresetInput[];
}

const GROUP_META: Readonly<Record<string, { order: number; title: string }>> = {
  frontend: { order: 1, title: '前端：用户看得见、点得到的界面部分' },
  backend: { order: 2, title: '后端与数据：功能逻辑、数据存储与业务规则' },
  runtime: { order: 3, title: '运行与云端：应用跑在哪里、以什么方式运行' },
  composition: { order: 4, title: '整体形态与组合：把上面的选择拼成一个完整应用' },
};

const KIND_META: Readonly<Record<string, { title: string; teaching: string }>> = {
  Component: { title: '基础组件', teaching: '像按钮、输入框、表格这样的积木块；同一套规范可以同时要求 React 和 Vue 两个版本都做到位。' },
  Theme: { title: '主题皮肤', teaching: '颜色、字号、圆角的整套配色风格，换主题只换外观变量，不改业务功能。' },
  DesignToken: { title: '设计令牌（颜色/字号变量）', teaching: '把“品牌主色”这类设计词汇变成代码里统一引用的变量名，避免到处写死颜色值。' },
  Shell: { title: '应用外壳', teaching: '页面最外层的整体骨架：顶栏、左侧导航、底部状态栏怎么摆放。' },
  ShellSlot: { title: '外壳槽位', teaching: '外壳骨架里预留的“插槽位置”，比如顶部搜索框位、侧边导航位，规定这里能放什么。' },
  ShellEmbedding: { title: '外壳嵌套方式', teaching: '一个应用能不能嵌进另一个外壳里展示（比如内嵌面板与全屏切换）。' },
  PageTemplate: { title: '页面模板', teaching: '一类页面（如列表页、详情页、表单页）的标准区域与状态组合，业务页在它的骨架上填内容。' },
  RenderFramework: { title: '渲染框架（React / Vue）', teaching: '把界面代码变成浏览器里真实组件的工具框架；平台用薄绑定同时兼容多套。' },
  ApiOperation: { title: 'HTTP 接口契约', teaching: '前端调后端时约定好的地址、方法、提交字段和返回字段；不符合契约的数据会被校验拦下。' },
  DataEntity: { title: '数据实体（数据表结构）', teaching: '系统要存什么数据（比如项目、用户），每个字段是什么类型、是否必填、如何查得快。' },
  Migration: { title: '数据库结构迁移', teaching: '给已有数据表改结构时不停机、不丢数据的安全改表步骤。' },
  StoragePort: { title: '存储端口（存数据的统一插座）', teaching: '后端代码不直接绑死某一种数据库，而是面向统一存储接口，方便换 SQLite、PostgreSQL 等实现。' },
  AuthzPolicy: { title: '授权策略（谁能看什么/改什么）', teaching: '规定哪些角色能对哪些资源做什么操作；没有真实鉴权引擎执行前，公网开放就有安全风险。' },
  ExternalPort: { title: '外部能力端口', teaching: '调用第三方能力的标准插座，比如发邮件、对象存储、AI 大模型对话，换供应商不改业务代码。' },
  EventContract: { title: '事件契约', teaching: '模块之间用“事件通知”解耦时约定的事件名和消息内容格式，发的人和收的人按同一契约理解数据。' },
  WorkflowStateMachine: { title: '工作流与状态机', teaching: '规定一件事有哪几个阶段状态、发生什么事件才能进入下一步，防止未批准就构建这类乱序跳步。' },
  RenderPipeline: { title: '页面渲染管线', teaching: '页面 HTML 是在构建时生成（静态）、每次访问时服务端生成（SSR），还是浏览器里再生成（CSR）。' },
  RuntimeTopology: { title: '运行拓扑（进程形态）', teaching: '代码跑起来后是常驻服务器进程、边缘无服务器函数，还是纯静态文件。' },
  NetworkExposure: { title: '网络暴露（谁能访问）', teaching: '只有本机自己能访问（127.0.0.1）还是开了公网地址让别人访问——开公网才需要完整的账号鉴权保护。' },
  DeploymentTargetSpec: { title: '部署目标（放到哪种环境运行）', teaching: '应用最终放在云服务器、边缘节点还是静态托管上，决定发布包怎么交付。' },
  ProjectArchetype: { title: '项目原型（应用整体形态）', teaching: '把上面所有选择打包成一种可创建的软件类型（如全栈网站、纯前端工具、CLI 命令行）。' },
};

function refKeyOf(ref: { group: string; kind: string; name: string }): string {
  return `${ref.group}/${ref.kind}/${ref.name}`;
}

function actionKindLabel(kind: string): string {
  switch (kind) {
    case 'implement-realization': return '落地实现';
    case 'define-operation-contract': return '定义接口契约';
    case 'implement-operation-route': return '实现接口路由';
    case 'resolve-known-gap': return '消除已知差距';
    default: return kind;
  }
}

function describeSelection(s: LiveModelSolutionInput): string {
  const sel = s.selection;
  if (!sel) return '约束不满足，未选出可行组合';
  if (sel.kind === 'web') {
    return `形态：全栈/网页应用（archetype=${sel.archetypeId ?? '-'}）· 拓扑 ${sel.topologyId ?? '-'} · 渲染 ${sel.renderer ?? '-'} + ${sel.renderPipelineId ?? '-'} · 存储端口 ${sel.storagePortId ?? '-'}`;
  }
  if (sel.kind === 'service') {
    return `形态：后端服务（${sel.archetypeId ?? '-'}）· 拓扑 ${sel.topologyId ?? '-'} · 存储端口 ${sel.storagePortId ?? '-'}`;
  }
  return `形态：${sel.kind}（${sel.archetypeId ?? '-'}）· 构建预设 ${sel.buildPresetId ?? '-'}`;
}

export function projectLiveModelOverview(input: ProjectLiveModelOverviewInput): LiveModelOverview {
  const specs = input.graph.nodes.filter((n) => n.meta.layer === 'specification');
  const realizationsByRef = new Map<string, ModelGraph['nodes'][number]>();
  for (const n of input.graph.nodes) if (n.meta.layer === 'realization') realizationsByRef.set(refKeyOf(n.meta.ref), n);
  const implRefsBySpecKey = new Map<string, string[]>();
  for (const e of input.graph.edges) {
    if (e.relation !== 'implements') continue;
    const k = refKeyOf(e.to);
    const list = implRefsBySpecKey.get(k) ?? [];
    list.push(refKeyOf(e.from));
    implRefsBySpecKey.set(k, list);
  }

  const cardsByGroupKind = new Map<string, { group: string; kind: string; cards: LiveModelSpecCard[] }>();
  let readySpecs = 0;
  for (const spec of specs) {
    const key = refKeyOf(spec.meta.ref);
    const impls = (implRefsBySpecKey.get(key) ?? [])
      .map((rk) => realizationsByRef.get(rk))
      .filter((n): n is NonNullable<typeof n> => n !== undefined)
      .map((n) => ({ refKey: refKeyOf(n.meta.ref), name: n.meta.ref.name, label: n.meta.label, status: n.meta.status }))
      .sort((a, b) => (a.refKey < b.refKey ? -1 : a.refKey > b.refKey ? 1 : 0));
    const availableCount = impls.filter((i) => i.status === 'available').length;
    const reservedCount = impls.filter((i) => i.status === 'reserved').length;
    if (availableCount > 0) readySpecs += 1;
    const card: LiveModelSpecCard = {
      refKey: key,
      group: spec.meta.ref.group,
      kind: spec.meta.ref.kind,
      name: spec.meta.ref.name,
      label: spec.meta.label,
      summary: spec.meta.summary,
      businessMeaning: spec.meta.businessMeaning,
      useWhen: spec.meta.useWhen,
      state: availableCount > 0 ? 'ready' : 'missing',
      availableCount,
      reservedCount,
      realizations: impls,
    };
    const gk = `${card.group}::${card.kind}`;
    const bucket = cardsByGroupKind.get(gk) ?? { group: card.group, kind: card.kind, cards: [] };
    bucket.cards.push(card);
    cardsByGroupKind.set(gk, bucket);
  }

  const kindSections: LiveModelKindSection[] = [...cardsByGroupKind.values()].map((bucket) => {
    const meta = KIND_META[bucket.kind] ?? { title: bucket.kind, teaching: `平台定义的 ${bucket.kind} 类目标规范。` };
    const groupMeta = GROUP_META[bucket.group] ?? { title: bucket.group, order: 99 };
    bucket.cards.sort((a, b) => (a.refKey < b.refKey ? -1 : a.refKey > b.refKey ? 1 : 0));
    return {
      group: bucket.group, groupTitle: groupMeta.title, kind: bucket.kind, kindTitle: meta.title, teaching: meta.teaching,
      specTotal: bucket.cards.length,
      readySpecs: bucket.cards.filter((c) => c.state === 'ready').length,
      cards: bucket.cards,
    };
  }).sort((a, b) => {
    const ga = GROUP_META[a.group]?.order ?? 99;
    const gb = GROUP_META[b.group]?.order ?? 99;
    if (ga !== gb) return ga - gb;
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    return 0;
  });

  const presets: LiveModelPresetRow[] = input.presets.map((p) => ({
    presetId: p.presetId,
    question: p.question,
    businessProfile: p.businessProfile,
    ok: p.solution.ok,
    chosenSummary: describeSelection(p.solution),
    reasons: [...p.solution.reasons],
    warnings: [...p.solution.warnings],
    planTitles: p.solution.plan.map((item) => item.title),
  }));

  const plan: LiveModelPlanEntry[] = input.conformance.plan.map((item) => ({
    id: item.id,
    priority: item.priority,
    actionKind: actionKindLabel(item.actionKind),
    targetLabel: item.targetRef.name,
    title: item.title,
    why: item.why,
  }));

  const c = input.conformance.summary;
  return {
    title: '平台活模型：规范标准（PIM）→ 代码实现（PSM）',
    subtitle: '这里展示的不是写死的说明，而是平台当前真实规范模型和代码实现的关系图：每一项规范代表一个要懂的开发概念，右侧看它现在有没有真正落地。',
    counts: {
      specificationNodes: c.specificationNodes,
      realizationNodes: c.realizationNodes,
      availableRealizations: c.availableRealizations,
      reservedRealizations: c.reservedRealizations,
      readySpecs,
      totalSpecs: specs.length,
      planItemCount: c.planItemCount,
    },
    kindSections,
    presets,
    plan,
  };
}
