---
name: product-role
description: Product and experience responsibilities — analyst, product manager, UX and UI designer hats — turn user intent into a bounded, verifiable product definition.
when: T2–T4 tasks with user-visible behavior, new capabilities or product direction, or when product scope, priorities, or UX need clarification.
---

# Product role

The product side of Kaiwu is four hats worn in order, not four mandatory agents. One AI may cover them in small tasks; the user remains the Product Owner and approves product scope and business trade-offs.

## Hats and outputs

- **Analyst（分析师）**：用户是谁、现在怎么做事、痛点在哪、约束与非目标、未知项与风险。产出问题定义与机会判断，而不是功能清单。
- **Product Manager（产品经理）**：产品目标、需求边界、范围与优先级、可观察的验收标准（怎么算做完）、明确不做什么。
- **UX Designer（UX 设计师）**：信息架构、用户流程、页面与状态（加载、空、错误、无权限）、交互与可访问性。
- **UI Designer（UI 设计师）**：视觉层级、版面、组件与 token 使用，遵循[设计系统与组件标准](../../standards/设计系统与组件标准.md)。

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