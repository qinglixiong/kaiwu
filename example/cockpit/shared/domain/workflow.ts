/**
 * 作业流程文档体系（规则内核，作为数据承载）。
 * 七步流程 + 分拣协议 + 上下文分层 + 文档分类，是驾驶舱"承载"的规则内容——
 * 结构化数据，人机都能读到：可被界面渲染、被 AI 读取、被门禁校验。
 * 不散落成 md，避免"东补一下西补一下"的漂移。
 */

/** 七步开发流程（从对话到收口的标准答案） */
export const WORKFLOW_STEPS = [
  { step: 1, name: '意图分流', desc: '问答 / 讨论 / 施工分开；纯问答不写文件' },
  { step: 2, name: '分拣', desc: '定「哪个项目 × 哪一面」，三行说给用户' },
  { step: 3, name: '复述确认', desc: '开工前复述理解与方案，经用户确认才动手' },
  { step: 4, name: '建任务 + 领租约', desc: '建任务卡、领租约；一个工作树一个写入者' },
  { step: 5, name: '施工与传播', desc: '代码、契约、测试、文档同变；按传播表回写' },
  { step: 6, name: '验证与验收', desc: '验证只记已做事实；人的判断只在方向 / 口径 / 不可逆动作' },
  { step: 7, name: '收口', desc: '更新状态与决策、放租约、归档' },
] as const

/** 分拣协议：施工前只问两个问题，用三行说给用户 */
export const SORT_PROTOCOL = {
  question: '哪个项目 × 哪一面',
  template: '分拣：<项目> × <控制面 / 平台面 / 项目面>\n依据：<用户原话或文件>\n要做 / 不做：<边界>',
} as const

/** 上下文递进加载的四层（每次会话按序加载，不一次倒满） */
export const CONTEXT_LAYERS = [
  { layer: 'L0', name: '用户背景', load: '每次会话最先', live: '全局（跨项目不变）' },
  { layer: 'L1', name: '项目规则', load: '每次会话常驻', live: '根 AGENTS.md' },
  { layer: 'L2', name: '当前任务', load: '开工时', live: '驾驶舱（本模块）' },
  { layer: 'L3', name: '运行时检索', load: '按需', live: '代码 / 门禁 / grep' },
] as const

/** 文档三类 + 生命周期（一条规则只有一个家） */
export const DOC_KINDS = [
  { kind: 'rule', meaning: '人写规范：规则、契约、链路、决策' },
  { kind: 'derived', meaning: '生成物：从代码 / 数据生成，禁手改' },
  { kind: 'fact', meaning: '项目事实：验收快照、能力缺口、部署拓扑' },
] as const
