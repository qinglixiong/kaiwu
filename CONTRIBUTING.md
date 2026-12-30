# 贡献指南 · 开物（Kaiwu）

## 一、按需验证，再提交

仓库没有强制开发门禁，也不设合并前必过的 CI 检查。以下命令都是**手动诊断**，按改动风险选择：

```bash
npm install                    # 安装锁定的开发工具链依赖
npm run check                  # 手动诊断：密钥不入库 + 类型检查（两项，秒级）
npm run test:scope   # 诊断：按改动影响面选测（只跑依赖闭包含本次改动的用例）
npm run check:docs             # 手动诊断：文档入口、链接、内联路径与 ADR 索引
npm run contracts:check        # 手动诊断：契约类型与生成物一致
node platform/tools/check-projects.ts  # 手动诊断：独立项目检查
```

提交前钩子（可选启用：`git config core.hooksPath .githooks`）只做暂存文件密钥扫描与 JS 语法检查，不跑测试。日常改完不例行跑检查，只对拿不准的点跑最小相关用例（独立项目在各自仓库内跑 `check.ts`）。格式立场：不引入 Prettier/ESLint；**不要提交任何密钥**。

## 二、分支与 PR

- 一项任务一个短期分支，从最新 `main` 创建；通过 PR 合入 `main`，合并后删除工作分支。
- 提交信息建议 `feat:` / `fix:` / `docs:` / `chore:` 等前缀；带 `-s` 签名（DCO）。
- PR 必须说明改动、实际执行过的验证命令与结果（未跑就写未验证）、风险与回滚；不得删除有效断言或伪造测试结果。

## 三、贡献许可

本项目以 Apache License 2.0 开源。你保留自己贡献部分的**著作权**；有意提交给本项目的贡献（PR、补丁、代码、文档等）按 [Apache License 2.0](LICENSE) 第 5 条以同一许可证授权，除非你在提交时明确声明其他许可。

请确认你的贡献由你原创，或你已取得足够授权；不包含第三方受限代码；不违反你的雇主协议。

## 四、品牌与商标

- **开物 / Kaiwu** 与项目标识由维护者持有，不随代码许可一并授予。
- 你可以 fork、改名、商用，但**不得继续使用「开物 / Kaiwu」名称与标识**，也不得暗示你的分支是官方版本。
- 引用本项目做介绍、教程、对比时，正常提及名称不需要授权。

## 五、治理

- **贡献开放、决策集中**：产品方向、品牌、发布节奏由维护者最终决定（BDFL 模式），重大变更会公开说明理由。
- 不接受把许可证改得更严的提案；也不接受引入与本项目定位冲突的依赖。
- 架构与治理规则见 [`platform/governance/architecture/架构与治理索引.md`](platform/governance/architecture/架构与治理索引.md)。

## 六、提交什么最有价值

1. 面向真实产品的平台能力资产（`platform/frontend`、`platform/backend`、`platform/public`，准入见 `platform/tools/check-capabilities.ts` 与各能力包 `.capability.json`）；
2. 门禁规则（能抓住一类真实事故的，比十条风格建议有用）；
3. 模板、工作区工具、契约校验与真实独立产品验证；
4. 文档纠错与治理路径清理（唯一事实源、去除陈旧指针）。
