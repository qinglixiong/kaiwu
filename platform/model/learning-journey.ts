/** 教学主线投影：从全平台模型图直接推出"小白最容易听懂的开发顺序"，不维护第二份资产事实。 */
import type { ModelGraph, ModelRef, ModelStatus } from './shared/index.ts';

export interface LearningJourneyItem {
  readonly ref: ModelRef;
  readonly kind: string;
  readonly name: string;
  readonly label: string;
  readonly status: ModelStatus;
  readonly summary: string;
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
  readonly changeLater: string;
}

const STAGE_BLUEPRINTS: readonly StageBlueprint[] = [
  {
    id: 'appearance',
    title: '界面长什么样',
    question: '我的应用用什么颜色、字体，页面上有哪些按钮、输入框和表格？',
    kinds: ['DesignToken', 'Theme', 'Component'],
    changeLater: '以后换配色或深浅色，只换主题，不动业务功能；组件样式也在资产包里统一改。',
  },
  {
    id: 'skeleton',
    title: '页面骨架怎么搭',
    question: '导航栏、侧边栏、内容区各放在哪里？列表页、详情页大概长什么结构？',
    kinds: ['Shell', 'ShellSlot', 'Navigation', 'PageTemplate', 'IconSet', 'Primitive'],
    changeLater: '同一套页面内容可以挂到不同应用外壳或布局上；外壳与组件结构位分开演化。',
  },
  {
    id: 'interaction-and-framework',
    title: '页面怎么动起来、用哪个前端框架',
    question: '按钮点了怎么响应？底层用 React 还是 Vue？页面是服务端先画好还是浏览器里画？',
    kinds: ['Renderer', 'ClientRuntime', 'RenderMode', 'ShellAdapter', 'ViewRuntime', 'ViewBinding'],
    changeLater: '业务组件的核心交互逻辑在核心层，React/Vue 只是薄绑定层；选保留位框架会明确报错，不会偷偷换框架。',
  },
  {
    id: 'data-and-backend',
    title: '数据存在哪、别人怎么一起用',
    question: '数据是只存在我自己电脑上，还是存在服务器里让大家一起读写？有没有后端接口？',
    kinds: ['StorageAdapter', 'Port', 'HttpApi', 'AccessControl', 'HostCapability'],
    changeLater: '存储和接口按端口契约（Port）接入适配器，换数据库或存储实现不需要重写页面。',
  },
  {
    id: 'runtime-and-cloud',
    title: '程序跑在哪、云端是什么意思',
    question: '应用是跑在我本机，还是放到别人也能访问的公网上？云端一定要租云厂商服务器吗？',
    kinds: ['AppShape', 'HostRuntime', 'DeploymentTarget', 'Environment'],
    changeLater: '让别人能访问（开公网）和必须放在云厂商服务器是两回事：自有主机或服务器进程开公网同样属于云端访问。',
  },
  {
    id: 'package-and-release',
    title: '怎么打包、发布和交付',
    question: '做好的应用怎么变成一个能交付给客户的安装包、静态站点或发布版本？',
    kinds: ['BuildPreset', 'Profile', 'ProjectTemplate', 'Release'],
    changeLater: '构建方式按预设登记，工程模板和 Profile 对应不同交付形态；新增交付目标不改页面资产。',
  },
];

function statusPhrase(items: readonly LearningJourneyItem[], labelMap: Readonly<Record<string, string>> = {}): string {
  const avail = items.filter((i) => i.status === 'available').map((i) => labelMap[i.name] ?? i.label);
  const reserved = items.filter((i) => i.status === 'reserved').map((i) => labelMap[i.name] ?? i.label);
  const parts: string[] = [];
  if (avail.length > 0) parts.push(`现在可用：${avail.slice(0, 6).join('、')}${avail.length > 6 ? `等 ${avail.length} 项` : ''}`);
  if (reserved.length > 0) parts.push(`预留了位置、尚未做完：${reserved.slice(0, 6).join('、')}${reserved.length > 6 ? `等 ${reserved.length} 项` : ''}`);
  return parts.join('；');
}

export function projectLearningJourney(graph: ModelGraph): LearningJourney {
  const toItem = (node: ModelGraph['nodes'][number]): LearningJourneyItem => ({
    ref: node.meta.ref, kind: node.meta.ref.kind, name: node.meta.ref.name,
    label: node.meta.label, status: node.meta.status, summary: node.meta.summary,
  });
  const byKind = (kinds: readonly string[]): LearningJourneyItem[] =>
    graph.nodes.filter((n) => kinds.includes(n.meta.ref.kind))
      .sort((a, b) => (a.meta.status === b.meta.status ? a.meta.ref.name.localeCompare(b.meta.ref.name) : a.meta.status === 'available' ? -1 : 1))
      .map(toItem);

  const bindingItems = byKind(['ComponentBinding']);
  const bindingAvailable = bindingItems.filter((i) => i.status === 'available').length;

  const stages: LearningJourneyStage[] = STAGE_BLUEPRINTS.map((bp, index) => {
    const items = byKind(bp.kinds);
    const availableCount = items.filter((i) => i.status === 'available').length;
    const reservedCount = items.length - availableCount;
    const teachingParts = [`${bp.question.replace(/？$/, '')}——这一步看的就是下面这些资产。`];
    if (availableCount > 0) teachingParts.push(`当前共 ${items.length} 项相关资产模型，其中 ${availableCount} 项已可用、${reservedCount} 项是预留位置。`);
    if (bp.id === 'appearance') {
      const themes = items.filter((i) => i.kind === 'Theme').length;
      const comps = items.filter((i) => i.kind === 'Component').length;
      teachingParts.push(`平台现在登记了 ${themes} 套主题和 ${comps} 个基础组件，视觉规矩（颜色、字号、间距令牌）在主题里统一管。`);
    } else if (bp.id === 'interaction-and-framework') {
      const renderers = items.filter((i) => i.kind === 'Renderer');
      teachingParts.push(`前端渲染框架现状：${statusPhrase(renderers, { react: 'React', vue: 'Vue' })}。`);
      if (bindingItems.length > 0) {
        teachingParts.push(`每个组件在 React/Vue 下的薄绑定也已单独建模：${bindingItems.length} 个绑定位置中 ${bindingAvailable} 个已有真实实现，其余为预留位。`);
      }
    } else if (bp.id === 'runtime-and-cloud') {
      const targets = items.filter((i) => i.kind === 'DeploymentTarget');
      if (targets.length > 0) teachingParts.push(`部署目标现状：${statusPhrase(targets)}。`);
    }
    return {
      id: bp.id,
      step: index + 1,
      title: bp.title,
      question: bp.question,
      teaching: teachingParts.join(' '),
      changeLater: bp.changeLater,
      items,
      availableCount,
      reservedCount,
      nextStageId: STAGE_BLUEPRINTS[index + 1]?.id ?? null,
    };
  });

  return {
    title: '从一个想法到一个应用：六步开发主线',
    subtitle: '按一个不懂代码的人认识应用的顺序组织：先看长相，再搭骨架，再看怎么动起来、数据放哪、跑在哪、最后怎么交付。所有条目与可用状态直接来自平台模型图。',
    stages,
  };
}
