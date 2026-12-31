/**
 * 教学主线投影：直接从规范层（PIM）节点推出"小白最容易听懂的开发顺序"，不维护第二份手写资产清单。
 * 每个条目同时展示规范含义（businessMeaning/useWhen）与实现成熟度（沿 implements 查真实实现数量），
 * 让学习者明白"平台定义了什么标准"和"代码现在落地到什么程度"是两件事。
 */
import { implementationsOf, type ModelGraph, type ModelRef } from './shared/index.ts';

export interface LearningJourneyItem {
  readonly ref: ModelRef;
  readonly kind: string;
  readonly name: string;
  readonly label: string;
  readonly status: 'available';
  readonly summary: string;
  readonly businessMeaning: string;
  readonly implementationNote: string;
  /** 主题条目跳转资产详情用的真实主题包 id（从可用 ThemePackage 实现解析，查不到为 null，绝不硬编码）。 */
  readonly themeId: string | null;
}

export interface LearningJourneyStage {
  readonly id: string;
  readonly step: number;
  readonly title: string;
  readonly question: string;
  readonly teaching: string;
  readonly changeLater: string;
  readonly items: readonly LearningJourneyItem[];
  readonly availableCount: number;
  readonly reservedCount: number;
  readonly nextStageId: string | null;
}

export interface LearningJourney {
  readonly title: string;
  readonly subtitle: string;
  readonly stages: readonly LearningJourneyStage[];
}

interface StageBlueprint {
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly kinds: readonly string[];
  readonly teaching: string;
  readonly changeLater: string;
}

const STAGE_BLUEPRINTS: readonly StageBlueprint[] = [
  {
    id: 'appearance',
    title: '界面长什么样',
    question: '我的应用用什么颜色、字体，页面上有哪些按钮、输入框和下拉框？',
    kinds: ['DesignToken', 'Theme', 'Component'],
    teaching: '颜色、字号、间距先定义成设计令牌（Design Token），主题把一套令牌组合成整体风格，组件再按语义引用令牌。组件规范定义行为、状态与无障碍标准（对齐 W3C ARIA Authoring Practices），与 React/Vue 框架无关。',
    changeLater: '以后换配色或深浅色只换主题令牌；换框架时规范不变，只替换薄绑定实现。',
  },
  {
    id: 'skeleton',
    title: '页面骨架怎么搭',
    question: '导航栏、侧边栏、内容区各放在哪里？列表页、表单页大概长什么结构？',
    kinds: ['Shell', 'ShellSlot', 'PageTemplate', 'ShellEmbedding'],
    teaching: '应用外壳（Shell）规定整体框架，槽位（Slot）规定每块区域放什么导航或工具栏；页面模板是一类页面的参考配方（示范用，不是装配契约）。规范层先定义标准结构，外壳适配器（原生/Web Component/iframe）决定它嵌进什么宿主。',
    changeLater: '同一套内容可以挂进不同外壳或嵌入式宿主；新增布局模板只需实现对应 PageTemplate 规范。',
  },
  {
    id: 'interaction-and-framework',
    title: '页面怎么动起来、用哪个前端框架',
    question: '界面用 React 还是 Vue？组件逻辑跟框架代码是什么关系？',
    kinds: ['RenderFramework'],
    teaching: '核心状态与视图结构只写一份无头核心，View IR 描述要画什么节点，再由薄绑定交给 React 或 Vue 渲染。选择哪个框架是实现层绑定决策，不是规范层推倒重写。',
    changeLater: 'React/Vue 绑定可并列存在、随时替换；用户显式选了预留框架实现时引擎明确报错，绝不偷偷换框架。',
  },
  {
    id: 'data-and-backend',
    title: '数据与后端怎么管',
    question: '我的数据存成什么结构？接口收什么参数？谁能看谁不能看？',
    kinds: ['DataEntity', 'StoragePort', 'ApiOperation', 'AuthzPolicy', 'ExternalPort'],
    teaching: '数据实体用 JSON Schema 定义字段与必填规则；存储端口定义事务/CRUD 能力边界；API 契约定义每个接口的输入输出与错误码；权限策略与外部依赖（支付、邮件、AI 网关等）都用端口契约隔离。',
    changeLater: '换数据库或换外部供应商只换适配器实现；接口规范变更后可用 Codegen 引擎重新生成类型与接口契约代码。',
  },
  {
    id: 'runtime-and-cloud',
    title: '运行在什么地方、要不要上云',
    question: '页面在哪画出来？别人能不能从公网访问？放自己服务器还是云厂商？',
    kinds: ['RenderPipeline', 'RuntimeTopology', 'NetworkExposure', 'DeploymentTargetSpec'],
    teaching: '三个概念互相独立：渲染管线决定页面何时何地生成（构建时预渲染/请求时 SSR/纯客户端）；运行拓扑决定进程跑在哪；网络暴露决定谁能访问。特别注意：“开公网”不等于“必须用云厂商”——自有服务器开公网也是公网运行，只是托管位置不同。',
    changeLater: '改托管位置不必重写业务组件，改部署目标与网络暴露方案即可；但存储事务与鉴权能力需匹配所选场景。',
  },
  {
    id: 'package-and-release',
    title: '工程怎么成形、怎么交付',
    question: '我最终要的是网站、后台系统还是命令行工具？平台给我生成哪套工程？',
    kinds: ['ProjectArchetype'],
    teaching: '项目原型（ProjectArchetype）把上面所有决定收敛成一类完整应用形态。现有 Profile、构建预设和模板目录属于实现层（PSM），通过 implements 挂到原型规范下，你可以清楚看到每个原型现在有几套真实工程配方可用。',
    changeLater: '业务目标变了可以换原型重新推导组合方案（AppIntent → solveComposition），已有规范契约可保留复用。',
  },
];

/** 从规范层节点与 implements 实现计数纯函数推导 6 步学习主线。 */
export function projectLearningJourney(graph: ModelGraph): LearningJourney {
  const specNodes = graph.nodes.filter((n) => n.meta.layer === 'specification');

  const stages: LearningJourneyStage[] = STAGE_BLUEPRINTS.map((bp, idx) => {
    const items: LearningJourneyItem[] = specNodes
      .filter((n) => bp.kinds.includes(n.meta.ref.kind))
      .map((n) => {
        const impls = implementationsOf(graph, n.meta.ref);
        const available = impls.filter((i) => i.meta.status === 'available').length;
        const reserved = impls.filter((i) => i.meta.status === 'reserved').length;
        const implementationNote = impls.length === 0
          ? '实现层：暂无实现节点（待补齐）'
          : `实现层：${available} 可用${reserved > 0 ? ` · ${reserved} 预留位` : ''}`;
        const themeImpl = n.meta.ref.kind === 'Theme'
          ? (impls.find((i) => i.meta.status === 'available') ?? impls[0])
          : undefined;
        return {
          ref: n.meta.ref,
          kind: n.meta.ref.kind,
          name: n.meta.ref.name,
          label: n.meta.label,
          status: 'available' as const,
          summary: n.meta.summary,
          businessMeaning: n.meta.businessMeaning,
          implementationNote,
          themeId: themeImpl ? String((themeImpl.model as { themePackage?: string }).themePackage ?? themeImpl.meta.ref.name) : null,
        };
      });

    return {
      id: bp.id,
      step: idx + 1,
      title: bp.title,
      question: bp.question,
      teaching: bp.teaching,
      changeLater: bp.changeLater,
      items,
      availableCount: items.length,
      reservedCount: 0,
      nextStageId: idx + 1 < STAGE_BLUEPRINTS.length ? STAGE_BLUEPRINTS[idx + 1]!.id : null,
    };
  });

  return {
    title: '从零懂平台：六步看懂一个应用怎么立起来',
    subtitle: '顺序按不懂代码的人最容易上手的认知路径编排：先看界面长相与骨架，再理解框架、数据后端，最后搞懂部署上云与工程交付。卡片展示的是平台规范标准，角标显示代码实现落地进度。',
    stages,
  };
}
