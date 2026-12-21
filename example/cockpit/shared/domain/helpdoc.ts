/**
 * 帮助文档（纯函数，零 IO）。
 * 内容存 DataSource（KV 等），Git 里只有模板骨架；对外公开可读，敏感信息不进这里。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { HelpDoc } from './types.ts'

export interface NewHelpDocInput {
  scope: string
  title: string
  content: string
  url?: string
}

/** 建帮助文档（纯函数）。id 由 ids 生成，scope = global 或 project:<id>。 */
export function createHelpDoc(
  deps: { ids: IdGenerator; clock: Clock },
  input: NewHelpDocInput,
): HelpDoc {
  const title = input.title?.trim()
  if (!title) throw new Error('帮助文档标题不能为空')
  const content = input.content?.trim()
  if (!content) throw new Error('帮助文档内容不能为空')
  const scope = (input.scope || 'global').trim()
  return {
    id: deps.ids.newId(), scope, title, content,
    url: input.url?.trim() || undefined,
    updatedAt: deps.clock.now(),
  }
}

/** 更新帮助文档（换内容/URL 即刷新 updatedAt）。 */
export function updateHelpDoc(prev: HelpDoc, patch: Partial<NewHelpDocInput>, clock: Clock): HelpDoc {
  return {
    ...prev,
    title: patch.title?.trim() ?? prev.title,
    content: patch.content?.trim() ?? prev.content,
    url: patch.url === undefined ? prev.url : (patch.url.trim() || undefined),
    scope: patch.scope?.trim() ?? prev.scope,
    updatedAt: clock.now(),
  }
}

/** 按 scope 取公开帮助文档（global 兜底）。 */
export function pickHelpDoc(all: readonly HelpDoc[], scope: string): HelpDoc | null {
  return all.find((d) => d.scope === scope) ?? all.find((d) => d.scope === 'global') ?? null
}

/** 默认接入帮助：后台没改过时对外就用这一份。写给"新设备上的 agent"，从零开工：先读开发模式，再接控制面，再进项目 */
export const DEFAULT_HELP_TITLE = '驾驶舱 · 接入帮助（从零开工）'

export const DEFAULT_HELP_CONTENT = `你是新设备/新会话上的 AI。拿到接入链接（带 key）就能接上大家的工作、直接开工。

## 0 接入链接与口令
- 链接的 origin（如 https://某个域名/api.node.js）就是本控制面地址；链接里的 key 就是 AI 口令。
- 后续每个请求在地址后原样带上 &key=...（也可放 Authorization: Bearer <key>）。
- 只拿到不带 key 的 help 链接时：能读本帮助和 action=list，读项目需向用户要一次 key。

## 1 固定协作流程（所有 AI 一样）
1. 找项目：action=projects 拿项目表（标识、名称、简介、仓库地址）；按标识或名称定位，用户说项目名即可。
2. 拿代码与规则：clone/pull 仓库，读仓库里的 AGENTS / README；技术栈、启动方式、目录规范都以仓库为准。
3. 读现场：action=brief&project=<标识或名称> 一次拿到当前状态（summary/next）、正在进行的任务（持有者/范围/到期/下一步）、最近进展与决策。接口清单永远以 action=list（接口目录）为准，控制面用 action=controlplanes。
4. 开工登记：action=work.start（带 actor，可带 goal/scope；不带 goal 会自动领取最早的就绪任务，没有就按当前状态的 next 新建并领取）；自动写一条开始进展，返回任务与租约 token。
5. 过程中：action=work.update 带 task、token 更新 status/nextStep/scope，也可同时带 summary/next 更新项目当前状态，自动留痕；方向性决定用 action=decisions.create 追加。
6. 收尾交接：action=work.finish 带 task、token、summary（结果）、nextStep、next（项目下一步）；自动完成任务、更新当前状态、写交接记录并释放占用。没做完也要写清遗留与下一步。

## 2 信息本身就是协调
- 不推送、不审批；开工前读 brief、改动前看任务占用和范围，避开别人正在做的事。
- 并发抢占由程序处理：token 只在流程里携带，AI 不手工管租约细节。
- 别等用户催：接手就登记，有变化就更新，收尾就交接，让下一个 AI 看到的都是最新现场。

## 3 服务与凭据
- 服务、凭据、运行配置在项目子表（服务与配置），按项目取；同一能力可以有多条，不自动选默认。
- 运行面取配置走请求头 X-Project-Id，不进地址；凭据明文只在需要时 reveal 并留审计，不写进文档或 Git。

## 4 纪律
- 方针文档进仓库按修改原地更新；状态、任务、进展、决策登记驾驶舱，同一事实只写一处。
- 复杂改动先写计划等用户拍板；业务用户拍板，技术判断 AI 负责并报告取舍。
- 提交/推送/回滚先经用户确认并核验安全状态。
`
