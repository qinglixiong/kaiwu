# AGENTS 技能 = 专业知识层

技能目录名与 frontmatter `name` 用英文短横线，遵守 Agent Skills 行业约定；正文用中文。

**这里不是流水线，是按需加载的专业知识包。** 控制流决定工作怎么组织（`AGENTS/控制流/`），技能只决定"这一件事该用什么专业方法做"。每个 SKILL.md 的 frontmatter 带 `when:` 字段（何时加载），调度时按它匹配，不靠任何硬编码清单——**加一个专业 = 加一个目录 + SKILL.md + 在这里加一行路由，不改任何文档或注册表**。

frontmatter 三要素（行业 Agent Skills 约定）：`name`、`description`、`when`（何时加载）。正文按行业成熟结构：目标 → 行业方法 → 检查清单 → 常见困境 → 自检。

| 意图 | 技能 |
|---|---|
| 控制流选择（先简后繁、按形状加载） | `flow-selector/SKILL.md` |
| 用户背景 / 决策边界 | `user-profile/SKILL.md` |
| 澄清、状态卡、输出格式 | `communication/SKILL.md` |
| 写前审视、变更交付、收口 | `change-delivery/SKILL.md` |
| 写代码、配置、生成物 | `code-authoring/SKILL.md` |
| 写文档、发现事实写多处 | `documentation-authoring/SKILL.md` |
| 用户纠正、体系演进 | `system-evolution/SKILL.md` |
| 按原理核查 / 架构体检 | `first-principles/SKILL.md` |
| 跨模块、公共契约、架构演进 | `architecture-evolution/SKILL.md` |
| 新建 / 接手项目、按标准骨架开发 | `project-delivery/SKILL.md` |
| 前端 UI 布局、样式、多端适配 | `ui-design/SKILL.md` |
