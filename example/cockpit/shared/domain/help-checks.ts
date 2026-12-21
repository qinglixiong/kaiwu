/**
 * 帮助中心的「代码侧检查映射」：每个架构方面对应哪些门禁、跑什么命令。
 * 正文和补充说明可以在数据库里编辑；检查项属于仓库事实，只在代码里维护。
 */
export type HelpGateStatus = 'pass' | 'fail'

export interface HelpCheckIssue {
  /** 所属门禁 id（contract/architecture/design/...） */
  check: string
  /** 出问题的仓库相对路径（可为空） */
  file?: string
  /** 行号（可为空） */
  line?: number
  message: string
  /** 可选的修复提示（verify 提供时） */
  fix?: string
}

export interface HelpCheckRun {
  id: string
  at: number
  ok: boolean
  gates: Record<string, HelpGateStatus>
  /** 最近一次门禁的具体报错（截断保存），供方面页在未通过时直接显示 */
  issues?: HelpCheckIssue[]
  /** 记录来源，如 verify.mjs；解析失败时可以写明 */
  source: string
}

export interface HelpCheckCommand {
  label: string
  command: string
}

export interface HelpTopicCheck {
  gates: string[]
  commands: HelpCheckCommand[]
}

export const HELP_GATE_LABELS: Record<string, string> = {
  contract: '契约',
  architecture: '架构与依赖',
  design: '设计令牌',
  modules: '模块与导航',
  generated: '生成物与卫生',
  boundaries: '边界与能力',
  multiend: '多端一致',
  release: '发布合规',
}

const FULL_CHECK: HelpCheckCommand = { label: '全量验收', command: 'npm run check' }
const VERIFY_GATE: HelpCheckCommand = { label: '架构门禁', command: 'node --import ./foundation/tools/node-alias.mjs verify.mjs' }

export const HELP_TOPIC_CHECKS: Record<string, HelpTopicCheck> = {
  'topic-overview': { gates: ['contract', 'architecture', 'generated'], commands: [FULL_CHECK, VERIFY_GATE] },
  'topic-project': { gates: ['architecture', 'modules', 'generated', 'boundaries'], commands: [FULL_CHECK] },
  'topic-module': { gates: ['modules', 'architecture', 'generated'], commands: [FULL_CHECK] },
  'topic-page': { gates: ['modules', 'generated', 'design'], commands: [FULL_CHECK] },
  'topic-nav': { gates: ['modules', 'design', 'generated'], commands: [FULL_CHECK] },
  'topic-template': { gates: ['design', 'architecture'], commands: [FULL_CHECK] },
  'topic-component': { gates: ['design', 'contract', 'generated'], commands: [FULL_CHECK] },
  'topic-asset': { gates: ['contract', 'generated', 'boundaries'], commands: [FULL_CHECK] },
  'topic-adapter': { gates: ['contract', 'boundaries', 'generated'], commands: [FULL_CHECK] },
  'topic-check': { gates: ['contract', 'architecture', 'design', 'modules', 'generated', 'boundaries', 'multiend'], commands: [FULL_CHECK, VERIFY_GATE] },
  'topic-api': { gates: ['architecture', 'boundaries', 'contract'], commands: [FULL_CHECK] },
  'topic-data': { gates: ['architecture', 'generated', 'boundaries'], commands: [FULL_CHECK] },
  'topic-deploy': { gates: ['multiend', 'architecture', 'boundaries'], commands: [FULL_CHECK] },
  'topic-perf': {
    gates: ['design', 'generated'],
    commands: [
      { label: '首屏体积预算', command: 'npm run build' },
      { label: '全量验收', command: 'npm run check' },
    ],
  },
}

/** 取某方面所关联门禁的具体问题；没有记录时返回空数组。 */
export function helpCheckIssuesFor(run: HelpCheckRun | null | undefined, gates: readonly string[]): HelpCheckIssue[] {
  if (!run?.issues?.length) return []
  const wanted = new Set(gates)
  return run.issues.filter((issue) => wanted.has(issue.check))
}

/**
 * 各门禁的排查步骤：只在门禁未通过时显示在方面页「本方面检查」面板。
 * 属于仓库运行事实，和 HELP_TOPIC_CHECKS 一起在代码维护；详细背景与反例仍在帮助文档正文。
 */
export const HELP_GATE_REPAIRS: Record<string, string[]> = {
  contract: [
    '按报错文件定位：foundation 的对外能力先登记到契约，再让模块和页面引用。',
    '项目与前端只引用已登记的公开面，不直接引用地基内部文件。',
    '运行 npm run gen 刷新契约投影，再重跑 npm run check。',
  ],
  architecture: [
    '看报错两端：kernel 不依赖框架或上层，foundation 不引用 projects，项目不引用 backends/deploys，项目之间不互引。',
    '把共用逻辑下沉到公开面，或改为端口/适配器注入，保持依赖单向。',
    '改完重跑 npm run check。',
  ],
  design: [
    '把硬编码颜色、字号、间距替换为语义令牌，删除 TSX 静态内联 style。',
    '页面样式不写裸 px（媒体查询除外），交互使用基础组件而不是自写键盘/焦点逻辑。',
    '改完重跑 npm run check。',
  ],
  modules: [
    '核对目录：模块必须有 module.ts，页面必须有 page.ts 与 view.tsx，页面 id 与目录名一致，module.ts 不手写 pages。',
    '导航只通过页面声明的 children 生成；叶子带 path/tool/action，不在页面里自画导航树。',
    '运行 npm run gen 刷新装配清单，再重跑 npm run check。',
  ],
  generated: [
    '按报错定位过期投影或失效路径：改源目录或文档里的仓库完整相对路径，不手改 generated 文件。',
    '运行 npm run gen 重新生成所有投影与目录。',
    '重跑 npm run check 确认生成物一致。',
  ],
  boundaries: [
    '核对报错涉及的项目与部署目标：项目只用公开面，部署目标不互相依赖，外壳不读项目或全局配置。',
    '把项目专属逻辑收回项目 shared/ 或页面；服务能力做成适配器，不写进 foundation。',
    '改完重跑 npm run check。',
  ],
  multiend: [
    '组件契约只在 foundation/kernel/design 维护，contract.json 与 spec.ts 成套修改，id 与组件目录一致。',
    '确认注册表里的 binding 文件真实存在；预留端标注 skeleton，不冒充已实现。',
    '运行 npm run gen 重建投影，再重跑 npm run check。',
  ],
}

export interface HelpGateRepair {
  gate: string
  label: string
  steps: string[]
}

/** 取当前方面关联且未通过的门禁对应的修复步骤；全部通过或没有记录时返回空数组。 */
export function helpGateRepairsFor(run: HelpCheckRun | null | undefined, gates: readonly string[]): HelpGateRepair[] {
  if (!run) return []
  return gates
    .filter((gate) => run.gates[gate] === 'fail')
    .map((gate) => ({ gate, label: HELP_GATE_LABELS[gate] ?? gate, steps: HELP_GATE_REPAIRS[gate] ?? [] }))
    .filter((item) => item.steps.length > 0)
}
