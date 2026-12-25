# Kaiwu 治理历史档案

> 状态：archived / 仅供历史追溯，不是当前规范入口。

本目录保存已被当前架构、标准或 ADR 取代的历史治理文档、阶段方案、旧目录映射、审计和迁移记录。目录存在不代表其内容仍然生效。

## 当前权威入口

- 当前架构与治理导航：`../architecture/架构与治理索引.md`
- 当前 ADR 状态：`../decisions/README.md`
- 当前标准：`../standards/`
- 当前 AI 上下文：`../ai/加载协议.md`
- 本轮文档处置：`../evidence/文档全面审查与处置清单.md`

## 历史 Skill references

旧 Skills 的 references 资料已统一移入 [`legacy-skills/`](legacy-skills/README.md)，不再保留在活动 Skill 路径中。

## 使用规则

- 默认不加载本目录内容；仅在需要追溯历史决策、迁移原因或审计证据时按需读取。
- 历史文档中的 15-System/83-Layer、Jxx/Axx、固定目录、旧 MJS-only、旧门禁和旧工作流均不得自动视为当前规则。
- 如果代码、生成器、测试或 CI 仍引用本目录文件，先记录消费者并迁移，再考虑删除；不能仅凭路径位于 archive 就断言无消费者。
- 不得直接改写历史记录以制造其从未采用过当前架构的假象；通过新 ADR、状态说明和替代关系表达演进。
