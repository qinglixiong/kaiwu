# S15 · 开工轻闸门＋PR 机器校验（治理自施工批次）

> 拍板：用户 2026-12-21「D」（在 S14 之后补最后一层闭环：入口自包含解决规则送达；轻闸门管动手前先停一拍；PR 机器校验管交付必须带回执）。技能依据：governance-role v2.2 §三/§四/§五/§九。门禁：R-GOV-13、R-CN-20、R-CN-21。

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` §七 → 本卡 → `J_governance/J04_skills/流程/并行施工流程.md` → 目标层 README；第一回合只输出归口回执四行（归类→查承载→改哪层为何改→影响投影与不做范围）并停下，不调用工具、不建 worktree/改文件；等用户回「开工」后再做第 0 步。

## 第 0 步（不做不开工）
治理自施工：主树无其他在途改动（S10 工人在独立 worktree `../kaiwu-shells` 施工，不碰它）；只暂存本卡相关路径；冲突即停问治理。

## 范围与禁改
- 可写：`J_governance/J04_skills/技能/governance-role/SKILL.md`、`references/执行卡模板.md`、`流程/并行施工流程.md`、`流程/执行卡/S*.md`（重写统一开工必读块＋S10 口令＋本卡）、`J_governance/J09_control_plane/加载协议.md`、`J_governance/J06_scripts/脚本/检查内化与教学.mjs`、`J_governance/J06_scripts/脚本/检查PR回执.mjs`（新增）、`J_governance/J03_rules/规则清单.md`、`AGENTS.md`、`.github/PULL_REQUEST_TEMPLATE.md`、`.github/workflows/pr-checks.yml`、`J_governance/J10_console/out/index.html`（重建）
- 只读：A–I 业务代码与契约、A10 壳体/令牌与选型套基线字节、D08/B07 契约、S10 工人 worktree
- 禁改：S10 施工内容与 `../kaiwu-shells`；验证码/密钥；遇契约冲突或范围外改动停下问治理

## 交付物（缺一门禁红）
1. **轻闸门**：加载协议 §七、派工口令模板、执行卡模板、并行施工流程、全部 S 卡「开工必读」统一为「第一回合只出归口回执四行并停下，不调工具；等用户回『开工』后再动第 0 步」；S10 口令同步。
2. **PR 机器校验**：新增 `检查PR回执.mjs` 校验 PR 描述四项回执非空、执行卡号与 `[card:S<n>]` 一致、验证证据在职；接入 `.github/workflows/pr-checks.yml`。
3. **结构门禁**：`检查内化与教学.mjs` 追加校验模板/skill/并行流程含「第一回合」，全部 S 卡必读块含「加载协议＋归口回执＋第一回合」；负向自测必红。
4. **规则与交接模板**：规则清单 R-GOV-13 落地补 PR 机器校验；PR 模板标示 CI 校验项。

## 验收口径
- 全量 `node J_governance/J06_scripts/脚本/检查全部.mjs --fix --status` 全绿；
- 负向自测：临时副本删卡必读块/删「第一回合」→ 结构门禁红；`检查PR回执.mjs` 正例通过，空模板/卡号不符/证据空必红；
- 干净 worktree 复跑全量绿＋`out/index.html` 字节一致＋`检查可复现` 通过；
- 一次提交 message 带 `[card:S15]` → push → CI（发布验收台＋CI结论通知）success → `发布后验证.mjs` 通过且线上 commit == HEAD。

## 教学栏（义务，方法见认知地图·学习法）
每步汇报人话三件套＋每轮末 teach-back 一句；概念钉格＝Plan Mode 轻闸门／Policy as Code 交接门／入口-过程-交付三闭环；渐隐计数记入复盘。

## 过渡与退出
无过渡态：轻闸门与 PR 校验同批生效，可整提交回滚；退役条件＝会话平台原生支持首回合停住并等确认时，以平台闸门替换卡片口令（规则与 PR 校验保留）。