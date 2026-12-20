# 执行卡 S7 · E 域选型四层（E05/E06/E07/E09）

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` §七 → 本卡 → `J_governance/J04_skills/流程/并行施工流程.md` → 目标层 README；第一回合只输出归口回执四行（归类→查承载→改哪层为何改→影响投影与不做范围）并停下，不调用工具、不建 worktree/改文件；等用户回「开工」后再做第 0 步。

0. 开工先 worktree＋分支（分支名 wave2/e）；只改本域路径；不碰共享路径（J_governance/A10/D08 contracts/B07 contracts/I05/I08/.githooks/.github）。
1. 逐层交付：README 八项（若已有则更新放什么/行业参考）→ `J02_docs/层内结构/data/<层码>.json`（层内标准生成物）（对象边界/一手权威来源/14 维/公开接口/测试矩阵/演进）→ src（纯函数核心＋可替换 IO，index.mjs 统一导出）→ tests（正常/边界/失败/确定性，注入 clock/rng/sleep）。
2. 层要点（一手对标，不检索不下结论）：
   - E05 读模型：CQRS 读侧投影（Fowler CQRS / Microsoft CQRS pattern）；物化视图刷新、投影一致性 lag 度量；不写主库。
   - E06 事件存储：append-only、乐观并发（expectedVersion）、快照、重放（EventStoreDB / Marten 语义）；与 D05 事件契约对齐。
   - E07 搜索索引：倒排/分词/排序/分页游标（Elasticsearch/Lucene 语义简化纯内存实现＋可替换适配器）；与 E02 查询内核游标口径一致。
   - E09 复制：主从复制 lag/冲突解决（last-write-wins / vector clock 简化）、读己之写一致性开关（Dynamo/Postgres 流复制语义）。
3. 依赖：只许依赖已成熟层（E01–E04/E08、D04/D06、F07、H05/H06）；不 import 业务域。
4. 接回：把 4 行测试加进 `J_governance/J06_scripts/脚本/检查全部.mjs` steps（层码 E05/E06/E07/E09）——**若治理会话已接回则不要重复加**。
5. 验证：本域测试全绿 → 全量 `检查全部.mjs --fix --status` 绿 → 干净 worktree 复跑绿＋产物字节一致 → 一次提交 → push 分支 → 开 PR（ruleset 要求 CI publish 绿）→ 通知治理会话合并。
6. 披露：每层完成报一句（层码＋用例数）；不闷头批处理；遇契约冲突停下问治理会话。
## 教学栏（v2.2 retrofit）
方法见认知地图·学习法；义务见 governance-role §九。

## 提交标签
[card:S7]（R-CN-21）。
