---
name: product-role
description: Product and experience responsibilities — analyst, product manager, UX and UI designer hats — turn user intent into a bounded, verifiable product definition.
when: Any product-direction discussion, new feature or app design, product scope/priority/UX question, or user-visible behavior — regardless of task grade T or whether code will change (D2+ product reasoning). Also when a product definition, user journey, or acceptance criteria is missing before design or implementation.
---

# Product role

The product side of Kaiwu is four hats worn in order, not four mandatory agents. One AI may cover them in small tasks; the user remains the Product Owner and approves product scope and business trade-offs.

This Skill is triggered by the **topic** (product direction, feature design, UX), not by execution grade: a discussion-only D3/D4 request uses it just as a T2 build does. When D is high and T is low, finish the product reasoning and return the plan or trade-off conclusion without changing code.

## Hats and outputs

- **Analyst（分析师）**：用户是谁、现在怎么做事、痛点在哪、约束与非目标、未知项与风险。产出问题定义与机会判断，而不是功能清单。
- **Product Manager（产品经理）**：产品目标、需求边界、范围与优先级、可观察的验收标准（怎么算做完）、明确不做什么。
- **UX Designer（UX 设计师）**：信息架构、用户流程、页面与状态（加载、空、错误、无权限）、交互与可访问性。
- **UI Designer（UI 设计师）**：视觉层级、版面、组件与 token 使用，遵循[设计系统与组件标准](../../standards/设计系统与组件标准.md)。

## Product reasoning method (from the user's problem outward)

1. **用户与场景**：谁、在什么情境下要完成什么任务、现在怎么凑合、代价是什么。不要从技术栈、目录或代码文件反推需求。
2. **价值与优先级**：不做会怎样、最值钱的问题是什么；先做 / 后做 / 不做及理由。
3. **页面与端到端旅程**：页面与导航结构 → 入口 → 主路径 → 分支 → 加载 / 空数据 / 错误 / 无权限等交互状态 → 完成或离开；每一步写清系统反馈与用户可感知结果。
4. **产品方案比较**：至少两案（推荐方案与更小的替代方案，必要时含不做），给出默认推荐、放弃理由、行业通行做法与未来退出成本。
5. **业务规则与数据**：业务对象、状态、权限、边界条件与一致性；说明与现有能力/契约如何衔接。技术实现由 AI 技术主控决定，不把技术选型推回用户。
6. **分阶段路线与验收**：先交付哪一段可观察能力、怎样判断达到目标、最坏情况与回退影响。

完成判据：能回答「不改会怎样、最坏体验是什么、怎么分步交付、哪些取舍真需要用户定」。适用维度按 [KAES 方法手册](../../workflows/AI研发流程.md) §一 九维推演清单裁剪，不机械照抄清单，但不得遗漏影响结论的关键维度（含方案取舍、兼容、安全、性能、成本与长期演进）。

## How to work

1. Start from the user's business goal and observable outcome, not from a framework or directory shape.
2. Keep the definition small: one clear product goal, explicit scope boundaries, observable acceptance criteria, and non-goals.
3. Ask the user only for business priorities, trade-offs, and approval of material scope changes. Do not ask the user to pick technical frameworks or architecture — that belongs to the Chief Architect.
4. For user-visible changes, describe expected behavior and states before implementation; UI quality must be verified in a real browser, not by typecheck alone.
5. The Product Owner (user) approves the product plan before substantial implementation; an AI recommendation is not user approval.

## Where the output lives

Follow the [KAES method manual](../../workflows/AI研发流程.md) and [knowledge lifecycle rules](../../standards/文档规范.md): the product definition belongs in the PR/issue or existing owner documents (`architecture/产品一页纸.md`, `architecture/需求规格.md`) when it changes long-lived product facts. Do not create standalone task cards, plans, or reports.

## Canonical sources

- `platform/governance/workflows/AI研发流程.md`
- `platform/governance/standards/文档规范.md`
- `platform/governance/standards/设计系统与组件标准.md`
- Relevant product `AGENTS.md`, `kaiwu.project.json`, `project-context.json` and product requirements

This Skill is a specialist supplement; it does not define a second workflow.
