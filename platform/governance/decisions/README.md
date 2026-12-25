# 决策记录（ADR）索引

> 本目录是架构决策记录（Architecture Decision Record）唯一存放处，格式对标 MADR / Nygard ADR：一条决策一份文件、短而完整、编号永不复用、成文后不改写（需变更时立新 ADR 并在新文件写 `supersedes`，旧文件状态改 `superseded`）。必填字段与状态机由门禁 R-CN-23 校验。
> 状态取值：proposed（提议）／accepted（生效）／deprecated（不再推荐）／superseded（被新 ADR 取代）。
> 编号 0019–0025 为历史预留未成文，按编号稳定原则不补号、不复用。

共 64 条（当前分支；`ADR-0064` 仅存在于未合入的 PR #1 分支，不在此列。当前目标架构已由 ADR-0071 accepted；ADR-0065/0069 已 superseded；ADR-0070 接受 TypeScript-first / ESM-first）：

| 编号 | 标题 | 状态 | 日期 |
|---|---|---|---|
| [ADR-0001](./ADR-0001-%E6%9D%83%E9%99%90%E5%86%85%E6%A0%B8%E9%80%89Casbin%E8%A7%84%E6%A0%BC%E9%87%8D%E5%AE%9E%E7%8E%B0.md) | 权限内核选 Casbin 并规格重实现 | accepted | 2026-12-21 |
| [ADR-0002](./ADR-0002-cool-admin%E6%9D%83%E9%99%90%E8%A7%84%E5%88%99%E5%86%85%E5%8C%96%E8%BF%9BD09.md) | cool-admin 权限判定规则内化进 D09 | accepted | 2026-12-21 |
| [ADR-0003](./ADR-0003-cool-admin%E8%8F%9C%E5%8D%95%E6%9D%83%E9%99%90%E6%A8%A1%E5%9E%8B%E5%86%85%E5%8C%96.md) | 内化 cool-admin 菜单权限模型（用户-角色-菜单/按钮）进 D09 | accepted | 2026-12-21 |
| [ADR-0004](./ADR-0004-scaffold-master%E6%9D%83%E9%99%90%E4%B8%8E%E6%95%B0%E6%8D%AE%E8%8C%83%E5%9B%B4%E5%A5%97.md) | 内化 scaffold-master 权限与数据范围套进 D09（多套并存） | accepted | 2026-12-21 |
| [ADR-0005](./ADR-0005-scaffold-master%E5%85%A8%E9%87%8F%E8%A1%A5%E9%BD%90codegen%E6%97%A5%E5%BF%97CRUD%E5%8F%AF%E8%A7%86%E5%8C%96.md) | scaffold-master 全量补齐：代码生成器／日志查询／CRUD 守卫／GSAP 可视化／珍珠玻璃还原 | accepted | 2026-12-21 |
| [ADR-0006](./ADR-0006-%E5%86%85%E5%8C%96%E8%90%BD%E7%82%B9%E5%BD%92%E4%BD%8D%E4%B8%8E%E6%9D%83%E9%99%90%E5%A5%97%E9%80%89%E5%9E%8B%E6%9C%BA%E5%88%B6.md) | 内化落点归位与权限套选型机制（结构复核方案 C） | accepted | 2026-12-21 |
| [ADR-0007](./ADR-0007-%E5%88%86%E5%B1%82%E6%A0%87%E5%87%86%E8%A1%8C%E4%B8%9A%E5%AF%B9%E6%A0%87%E5%BD%92%E4%BD%8D%E5%94%AF%E4%B8%80%E6%BA%90%E4%B8%8E%E5%85%A5%E5%8F%A3%E5%B0%81%E8%A3%85.md) | 分层标准行业对标深度优化：归位判定唯一源＋入口封装 | deprecated | 2026-12-21 |
| [ADR-0008](./ADR-0008-%E5%85%A5%E5%8F%A3%E5%B0%81%E8%A3%85%E5%8D%87%E7%BA%A7%E6%9B%B4%E5%A5%BD%E7%BA%BFimports%E5%8E%9F%E7%94%9F%E9%A2%84%E9%98%B2.md) | 入口封装升级更好线：imports 字段原生预防 | accepted | 2026-12-21 |
| [ADR-0009](./ADR-0009-cool-admin%E7%95%8C%E9%9D%A2%E5%86%85%E5%8C%96%E4%B8%BAA10%E7%8B%AC%E7%AB%8B%E5%A4%96%E8%A7%82%E5%A5%97.md) | cool-admin 界面内化为 A10 独立外观套（表现面补齐） | accepted | 2026-12-21 |
| [ADR-0010](./ADR-0010-%E6%97%A0%E5%A4%B4%E9%A1%B9%E7%9B%AE%E5%85%A8%E9%87%8F%E5%86%85%E5%8C%96%E7%BB%9F%E4%B8%80mjs%E6%A0%88%E4%B8%8E%E4%BF%9D%E7%9C%9F%E5%AD%98%E6%A1%A3%E5%8C%BA.md) | 无头项目全量内化：保真存档区（MJS-only 约束已由 ADR-0070 取代） | deprecated | 2026-12-21 |
| [ADR-0011](./ADR-0011-%E6%97%A0%E5%A4%B4%E7%BB%84%E4%BB%B6%E4%B8%80%E4%BB%BD%E8%B5%84%E4%BA%A7%E5%A4%9A%E6%A1%86%E6%9E%B6%E8%96%84%E7%BB%91%E5%AE%9A.md) | 无头组件“一份资产 + 多框架薄绑定”（契约 / 纯内核 / 渲染模型 / 宿主绑定 / 生成器） | accepted | 2026-12-21 |
| [ADR-0012](./ADR-0012-%E7%BB%9F%E4%B8%80%E8%A3%85%E9%85%8D%E4%B8%8E%E9%A1%B9%E7%9B%AE%E5%B1%82%E8%A7%84%E8%8C%83.md) | 统一装配与项目层规范（projects/ 一项目一目录 + 根唯一开关 + C05 应用宿主） | deprecated | 2026-12-21 |
| [ADR-0013](./ADR-0013-%E5%85%A8%E9%83%A8%E5%8F%AF%E8%BF%90%E8%A1%8C%E8%B5%84%E4%BA%A7%E6%94%B6%E7%BC%96projects%E6%A0%87%E5%87%86%E9%A1%B9%E7%9B%AE.md) | 全部可运行资产收编 projects/ 标准项目（standalone 运行时 + 验收台项目化 + example 只留证据） | superseded | 2026-12-21 |
| [ADR-0014](./ADR-0014-%E9%A1%B9%E7%9B%AE%E5%A3%B3%E4%B8%8E%E5%A4%96%E8%A7%82%E8%87%AA%E9%80%89%E5%A3%B0%E6%98%8E%E5%8F%8A%E9%BB%98%E8%AE%A4%E5%A5%97%E6%9C%BA%E5%88%B6.md) | 项目壳与外观自选声明及默认套机制 | accepted | 2026-12-21 |
| [ADR-0015](./ADR-0015-%E5%A4%9A%E5%A3%B3%E9%A1%B9%E7%9B%AE%E5%88%87%E6%8D%A2%E6%9C%BA%E5%88%B6.md) | 多壳项目切换机制：同壳无感热切换 + standalone 注入通用切换器 | accepted | 2026-12-21 |
| [ADR-0016](./ADR-0016-%E5%86%85%E5%8C%96%E7%AD%89%E4%BB%B7%E9%87%8D%E5%AE%9E%E7%8E%B0%E8%A7%84%E7%A8%8B%E4%B8%8E%E9%80%90%E6%96%87%E4%BB%B6%E6%98%A0%E5%B0%84%E8%B4%A6%E6%9C%AC.md) | 内化＝等价重实现：逐文件映射账本 + 框架转换 + 表现等价验收 | deprecated | 2026-12-21 |
| [ADR-0017](./ADR-0017-%E5%A3%B3%E6%A7%BD%E4%BD%8D%E5%A5%91%E7%BA%A6%E4%B8%8E%E9%A1%B5%E9%9D%A2%E6%A8%A1%E5%9E%8B%E6%A0%87%E5%87%86.md) | 壳槽位契约（App Shell Named Slots）与页面模型标准 | accepted | 2026-12-21 |
| [ADR-0018](./ADR-0018-%E7%BB%84%E4%BB%B6%E6%A0%87%E5%87%86%E4%B8%8E%E5%94%AF%E4%B8%80%E6%BA%90.md) | 组件标准与唯一源（Component Manifest + Catalog + Conformance） | accepted | 2026-12-21 |
| [ADR-0026](./ADR-0026-S36-J10%E5%8F%91%E5%B8%83%E9%93%BE%E8%B7%AF%E5%8A%A0%E5%9B%BA.md) | S36 J10 发布链路加固：整目录发布与发布清单闭环 | accepted | 2026-12-21 |
| [ADR-0027](./ADR-0027-%E4%B8%9A%E5%8A%A1%E8%A3%85%E9%85%8D%E5%A5%97%E8%B5%84%E6%BA%90%E5%A5%91%E7%BA%A6%E9%A9%B1%E5%8A%A8CRUD.md) | 业务装配套：资源契约驱动的全链 CRUD | accepted | 2026-12-21 |
| [ADR-0028](./ADR-0028-%E4%B8%9A%E5%8A%A1%E8%A3%85%E9%85%8D%E5%A5%97v2%E8%83%BD%E5%8A%9B%E8%BE%B9%E7%95%8C%E4%B8%8E%E5%AE%89%E5%85%A8%E9%BB%98%E8%AE%A4.md) | 业务装配套 v2：能力边界与安全默认 | accepted | 2026-12-21 |
| [ADR-0029](./ADR-0029-Wave3%E4%B8%9A%E5%8A%A1%E8%A3%85%E9%85%8D%E5%A5%97%E5%85%A8%E6%A1%88%E4%B8%8E%E5%88%86%E5%8D%A1%E6%8E%A8%E8%BF%9B.md) | Wave3 业务装配套全案：分卡推进与声明式边界 | deprecated | 2026-12-21 |
| [ADR-0030](./ADR-0030-%E4%B8%9A%E5%8A%A1%E8%A3%85%E9%85%8D%E5%A5%97%E5%8F%AF%E7%94%A8%E6%80%A7%E5%BA%95%E5%BA%A7%E5%AE%9E%E7%8E%B0%E5%86%B3%E7%AD%96.md) | S28 可用性底座实现决策：系统域契约、浏览器运行时与单页体积 | deprecated | 2026-12-21 |
| [ADR-0031](./ADR-0031-S29%E4%B8%9A%E5%8A%A1%E9%97%AD%E7%8E%AF%E5%AE%9E%E7%8E%B0%E5%86%B3%E7%AD%96.md) | S29 业务闭环实现决策：跨资源用例、Outbox 自动化与轻量审批 | deprecated | 2026-12-21 |
| [ADR-0032](./ADR-0032-S30%E6%95%B0%E6%8D%AE%E8%BF%90%E8%90%A5%E5%AE%9E%E7%8E%B0%E5%86%B3%E7%AD%96.md) | S30 数据运营实现决策：XLSX/异步导入导出、权限进阶、报表看板与打印 | deprecated | 2026-12-21 |
| [ADR-0033](./ADR-0033-S31%E8%A7%84%E6%A8%A1%E5%8C%96%E4%B8%8E%E6%99%BA%E8%83%BD%E5%AE%9E%E7%8E%B0%E5%86%B3%E7%AD%96.md) | S31 规模化与智能实现决策：契约 DX、AI 操作闭环/MCP、多语言离线、模块组合与 J10 拆包 | deprecated | 2026-12-21 |
| [ADR-0034](./ADR-0034-%E4%B8%BB%E5%B9%B2%E6%95%B4%E5%90%88-main%E4%B8%8EWave3%E4%B8%9A%E5%8A%A1%E8%A3%85%E9%85%8D%E5%A5%97%E5%90%88%E5%B9%B6%E5%86%B3%E7%AD%96.md) | 主干整合：main（S32–S39）× Wave3 业务装配套（S26–S31/S36） | superseded | 2026-12-21 |
| [ADR-0035](./ADR-0035-%E8%A1%A8%E6%A0%BC%E6%A0%87%E5%87%86%E7%BB%84%E4%BB%B6%E5%86%85%E5%8C%96%E4%B8%8E%E5%9E%82%E7%9B%B4%E6%A0%B7%E6%9D%BF.md) | 表格标准组件内化与垂直样板（S42） | accepted | 2026-12-21 |
| [ADR-0036](./ADR-0036-%E9%AA%8C%E6%94%B6%E5%8F%B0%E6%B4%BE%E7%94%9F%E8%A7%86%E5%9B%BE%E5%8D%95%E5%A3%B3%E5%8C%96%E4%B8%8E%E7%BB%84%E4%BB%B6%E5%B1%95%E5%8F%B0%E9%9B%86%E6%88%90.md) | 验收台派生视图单壳化与组件展台集成 | deprecated | 2026-12-21 |
| [ADR-0037](./ADR-0037-%E6%B4%BE%E7%94%9F%E9%AA%8C%E6%94%B6%E9%A1%B9%E7%9B%AE%E7%BB%9F%E4%B8%80%E5%A3%B3%E4%B8%8E%E5%AF%BC%E8%88%AA%E7%89%87%E6%9E%B6%E6%9E%84.md) | 派生验收项目统一壳与导航片架构 | superseded（由 ADR-0038 收口为单派生站点 + 项目内模块；多派生站点/primary 发现不再采用） | 2026-12-21 |
| [ADR-0038](./ADR-0038-%E5%8D%95%E6%B4%BE%E7%94%9F%E7%AB%99%E7%82%B9%E4%B8%8E%E9%A1%B9%E7%9B%AE%E5%86%85%E6%A8%A1%E5%9D%97%E5%8C%96%E6%94%B6%E5%8F%A3.md) | 单派生站点与项目内模块化收口 | deprecated | 2026-12-22 |
| [ADR-0039](./ADR-0039-%E6%B4%BE%E7%94%9F%E7%AB%99%E7%82%B9%E5%86%85%E5%AE%B9%E6%89%80%E6%9C%89%E6%9D%83%E4%B8%8E%E4%B8%8A%E4%BC%A0%E9%A2%84%E7%AE%97.md) | 派生站点内容所有权与上传预算 | accepted | 2026-12-22 |
| [ADR-0040](./ADR-0040-%E7%BB%9F%E4%B8%80%E5%BC%80%E5%8F%91%E6%9C%8D%E5%8A%A1%E4%B8%8E%E9%AA%8C%E6%94%B6%E5%8F%B0%E5%A4%8D%E7%94%A8%E5%90%AF%E5%8A%A8.md) | 统一开发服务与验收台复用启动 | accepted | 2026-12-22 |
| [ADR-0041](./ADR-0041-%E7%8B%AC%E7%AB%8B%E9%A1%B6%E5%B1%82%E4%BB%93%E5%BA%93%E8%BF%81%E7%A7%BB%E4%B8%8E%E4%B8%8A%E4%B8%8B%E6%96%87%E7%AB%AF%E5%8F%A3%E9%9A%94%E7%A6%BB.md) | 独立顶层仓库迁移与上下文/端口隔离 | accepted | 2026-12-22 |
| [ADR-0042](./ADR-0042-%E6%B4%BB%E6%96%87%E6%A1%A3%E6%9C%BA%E5%88%B6%E4%B8%8E%E7%94%9F%E6%88%90%E9%97%A8%E7%A6%81.md) | 活文档机制：地图、生成器与收尾钩子 | deprecated | 2026-12-22 |
| [ADR-0043](./ADR-0043-%E5%AE%B9%E5%99%A8%E9%80%82%E9%85%8D%E5%99%A8%E5%A5%91%E7%BA%A6%E4%B8%8E%E5%A3%B3%E6%8E%A5%E5%85%A5%E8%A7%84%E7%A8%8B.md) | 容器适配器契约与壳接入规程 | accepted | 2026-12-22 |
| [ADR-0044](./ADR-0044-%E5%B9%B3%E5%8F%B0%E8%BD%AF%E4%BB%B6%E7%9B%AE%E5%BD%95%E4%B8%8E%E7%B3%BB%E7%BB%9F%E9%A1%B6%E5%B1%82.md) | 平台软件目录与系统顶层（保留发现目录思想；15 System 强制结构已退役） | accepted | 2026-12-22 |
| [ADR-0045](./ADR-0045-%E5%B9%B3%E5%8F%B0%E7%89%A9%E7%90%86%E7%9B%AE%E5%BD%95%E6%8C%89%E7%B3%BB%E7%BB%9F%E9%A1%B6%E5%B1%82%E8%BF%81%E7%A7%BB.md) | 平台物理目录按系统顶层迁移 | superseded | 2026-12-22 |
| [ADR-0046](./ADR-0046-%E5%B9%B3%E5%8F%B0%E5%8A%A0%E5%9B%BA%E8%A3%85%E9%85%8D%E5%BC%BA%E5%88%B6%E6%9C%AF%E8%AF%AD%E5%BD%92%E4%B8%80%E7%B3%BB%E7%BB%9F%E9%97%A8%E9%9D%A2%E4%B8%8E%E8%84%9A%E6%89%8B%E6%9E%B6.md) | 平台加固：装配强制、术语归一、系统门面试点与脚手架 | deprecated | 2026-12-22 |
| [ADR-0047](./ADR-0047-%E9%A1%B9%E7%9B%AE%E4%B8%BA%E4%B8%BB%E4%BD%93%E4%B8%8E%E5%9C%B0%E5%9F%BA%E8%83%BD%E5%8A%9B%E9%80%89%E7%94%A8%E5%8F%A3%E5%BE%84.md) | 项目为主体、地基为可选能力库：口径纠偏与能力选用声明 | accepted | 2026-12-22 |
| [ADR-0048](./ADR-0048-%E5%B9%B3%E5%8F%B0%E8%83%BD%E5%8A%9B%E5%8C%96%E4%BA%94%E5%B1%82%E8%A1%A5%E9%BD%90.md) | 平台能力化五层补齐：能力目录 v2、系统门面、真实依赖图、黄金路径配方、交付与运营 | deprecated | 2026-12-22 |
| [ADR-0049](./ADR-0049-%E7%BB%84%E4%BB%B6%E4%BD%93%E7%B3%BB%E6%94%B6%E6%95%9B%E7%BB%9F%E4%B8%80%E5%86%85%E6%A0%B8%E4%B8%8E%E5%A4%9A%E5%AE%BF%E4%B8%BB%E8%96%84%E7%BB%91%E5%AE%9A.md) | 组件体系收敛：统一无头内核 + 标准门面 + 多宿主薄绑定 | accepted | 2026-12-22 |
| [ADR-0050](./ADR-0050-%E6%8E%A7%E5%88%B6%E5%8F%B0%E5%A3%B3%E4%BD%93%E7%B3%BB%E7%BB%9F%E4%B8%80%E8%AE%BE%E8%AE%A1%E9%A2%86%E5%9F%9F%E4%BA%92%E6%96%A5%E4%B8%8Eshell-theme%E5%8F%8C%E5%AD%97%E6%AE%B5.md) | 控制台壳体统一：设计领域互斥与 shell/theme 双字段 | accepted | 2026-12-23 |
| [ADR-0051](./ADR-0051-%E4%BB%A4%E7%89%8C%E4%B8%BB%E9%A2%98%E5%9B%9B%E5%B1%82%E6%9C%BA%E5%88%B6%E4%B8%8E%E5%A3%B3%E5%87%A0%E4%BD%95%E5%BD%92%E4%BD%8D.md) | 令牌/主题四层机制与壳几何归位（primitives→语义分片→角色绑定→主题填值） | accepted | 2026-12-23 |
| [ADR-0052](./ADR-0052-%E9%83%A8%E7%BD%B2%E7%89%B9%E6%80%A7%E7%9F%A9%E9%98%B5%E4%B8%8E%E5%8F%AF%E6%8D%A2%E8%A3%85%E5%A5%91%E7%BA%A6.md) | 部署特性矩阵与可换装契约 | accepted | 2026-12-23 |
| [ADR-0053](./ADR-0053-%E5%A4%9A%E5%A3%B3%E5%8A%9F%E8%83%BD%E7%AD%89%E4%BB%B7%E5%A5%91%E7%BA%A6.md) | 多壳功能等价契约：三层底线、能力预检、矩阵生成器与 retiehe 热铁盒工作台壳 | accepted | 2026-12-23 |
| [ADR-0054](./ADR-0054-%E5%A4%9A%E5%A3%B3%E8%AE%BE%E7%BD%AE%E4%B8%AD%E5%BF%83%E4%B8%8E%E8%B4%A6%E5%8F%B7%E5%A4%96%E8%A7%82%E5%81%8F%E5%A5%BD.md) | 多壳设置中心与账号外观偏好：宿主级共享弹层与 settings-center 底线能力 | accepted | 2026-12-23 |
| [ADR-0055](./ADR-0055-%E6%B8%B2%E6%9F%93%E4%B8%8E%E6%95%B0%E6%8D%AE%E4%B8%A4%E8%BD%B4%E8%A7%A3%E8%80%A6%E6%B5%8F%E8%A7%88%E5%99%A8%E8%BF%90%E8%A1%8C%E6%97%B6%E4%B8%BA%E4%B8%BB.md) | 渲染与数据两轴解耦：浏览器运行时为主、服务端降为可选（SSR 非必需）【讨论稿】 | proposed | 2026-12-23 |
| [ADR-0056](./ADR-0056-%E8%B7%A8%E7%AB%AF%E5%93%8D%E5%BA%94%E5%BC%8F%E5%94%AF%E4%B8%80%E5%A5%91%E7%BA%A6%E8%AE%BE%E7%BD%AE%E4%B8%AD%E5%BF%83%E5%85%A8%E9%87%8F%E5%AF%B9%E6%A0%87%E4%B8%8E%E5%86%85%E5%8C%96%E5%88%86%E8%BD%A8.md) | 跨端响应式唯一契约、设置中心全量对标与内化分轨 | accepted | 2026-12-23 |
| [ADR-0057](./ADR-0057-%E6%A0%87%E5%87%86%E8%A1%8C%E5%AE%B9%E5%99%A8%E4%B8%8E%E8%A1%A8%E6%A0%BC%E5%9B%BA%E5%AE%9A%E6%A0%BC%E5%BC%8F.md) | 标准行容器与表格固定格式：Row 四类语义预设、默认横向滚动与显式 wrap/collapse | accepted | 2026-12-23 |
| [ADR-0058](./ADR-0058-%E9%A9%BE%E9%A9%B6%E8%88%B1%E4%B8%BB%E9%A2%98%E5%9F%BA%E7%BA%BF%E8%BF%98%E5%8E%9F%E4%B8%8E%E8%A7%86%E8%A7%89%E5%9F%BA%E7%BA%BF%E9%94%81%E5%AE%9A.md) | 驾驶舱主题基线还原与视觉基线锁定：Qoder 原值、发丝边框与 baseline.json 门禁 | accepted | 2026-12-24 |
| [ADR-0059](./ADR-0059-%E6%A0%87%E5%87%86Select%E9%97%A8%E6%88%B7%E6%B5%AE%E5%B1%82%E4%B8%8E%E5%88%86%E9%A1%B5%E4%B8%8B%E6%8B%89%E7%B3%BB%E7%BB%9F%E4%BF%AE%E5%A4%8D.md) | 标准 Select 门户浮层与分页下拉系统修复：宽度受容器约束、门户定位与视口翻转 | accepted | 2026-12-24 |
| [ADR-0060](./ADR-0060-%E7%BB%9F%E4%B8%80%E6%B5%AE%E5%B1%82%E5%9F%BA%E7%A1%80%E5%B1%82%E4%B8%8E%E6%A0%87%E5%87%86%E6%B5%AE%E5%B1%82%E7%BB%84%E4%BB%B6%E5%85%A8%E9%87%8F%E6%B2%BB%E7%90%86.md) | 统一浮层基础层与标准浮层组件全量治理：门户/定位/模态栈、Popover/Menu 标准组件、宿主/壳/项目全量迁移 | accepted | 2026-12-24 |
| [ADR-0061](./ADR-0061-%E5%A3%B3%E5%86%85%E5%B1%80%E9%83%A8%E5%AF%BC%E8%88%AA%E5%8D%8F%E8%AE%AE%E4%B8%8E%E9%A6%96%E5%B1%8F%E6%80%A7%E8%83%BD%E6%94%B6%E5%8F%A3.md) | 壳内局部导航协议与首屏性能收口：A10 共享局部导航运行时、C05 片段协议、三壳接入、首帧防跳与静态资源协商缓存 | accepted | 2026-12-24 |
| [ADR-0062](./ADR-0062-%E5%B9%B3%E5%8F%B0%E8%B5%84%E4%BA%A7%E4%B8%89%E7%BA%A7%E5%B0%81%E9%A1%B6%E4%B8%8E%E8%AE%BE%E8%AE%A1%E8%B5%84%E4%BA%A7%E7%AB%96%E5%88%87%E8%AF%95%E7%82%B9.md) | 平台资产三级封顶与设计资产竖切试点 | accepted | 2026-12-24 |
| [ADR-0063](./ADR-0063-%E5%BD%A2%E6%80%81%E8%BF%87%E6%B8%A1%E9%97%A8%E7%A6%81%E5%90%8C%E6%AD%A5%E6%94%B9%E5%86%99%E4%B8%8EAHA%E8%B1%81%E5%85%8D%E5%8F%A3%E5%BE%84.md) | 形态过渡门禁同步改写与 AHA 豁免口径 | accepted | 2026-12-24 |
| [ADR-0065](./ADR-0065-AI%E5%BC%80%E5%8F%91%E6%95%88%E7%8E%87%E4%BC%98%E5%85%88%E7%9A%84%E5%85%A8%E4%BB%93%E5%BA%93%E7%9B%AE%E6%A0%87%E6%9E%B6%E6%9E%84%E5%9F%BA%E7%BA%BF.md) | AI 开发效率优先的全仓库目标架构基线 | superseded | 2026-12-25 |
| [ADR-0066](./ADR-0066-%E6%B4%BE%E7%94%9F%E7%AB%99%E7%82%B9%E5%9C%A8%E9%A1%B9%E7%9B%AE%E8%87%AA%E5%8C%85%E5%90%AB%E5%8F%A3%E5%BE%84%E4%B8%8B%E7%9A%84%E5%AD%98%E7%BB%AD.md) | 派生站点在项目自包含口径下的存续（采纳 A·退役） | accepted | 2026-12-25 |
| [ADR-0067](./ADR-0067-R-CN-24%E9%A1%B5%E9%9D%A2%E6%A8%A1%E5%9E%8B%E5%8F%A3%E5%BE%84%E8%BF%81%E7%A7%BB%E4%B8%BA%E8%A7%86%E5%9B%BE%E6%A8%A1%E5%9E%8B%E5%8F%8C%E6%A8%A1%E5%9D%97%E8%A6%86%E7%9B%96.md) | R-CN-24 页面模型口径迁移为「视图模型 + 渲染」双模块覆盖 | accepted | 2026-12-25 |
| [ADR-0068](./ADR-0068-%E5%B7%A5%E7%A8%8B%E6%B2%BB%E7%90%86%E5%88%86%E5%B1%82%E7%BA%A0%E5%81%8F%E4%B8%8E%E9%BB%98%E8%AE%A4%E5%B1%80%E9%83%A8%E9%AA%8C%E8%AF%81.md) | 工程治理分层纠偏与默认局部验证（L0–L3） | accepted | 2026-12-25 |
| [ADR-0069](./ADR-0069-%E5%BC%80%E7%89%A9%E6%95%B4%E4%BD%93%E6%9E%B6%E6%9E%84%E7%BA%A0%E5%81%8F%E4%B8%8E%E4%B8%89%E5%B1%82%E5%86%BB%E7%BB%93%E6%9E%B6%E6%9E%84.md) | 开物整体架构纠偏与三层冻结架构 | superseded | 2026-12-25 |
| [ADR-0070](./ADR-0070-TypeScript-First%E4%B8%8EESM-First%E8%AF%AD%E8%A8%80%E5%86%B3%E7%AD%96.md) | TypeScript-First、ESM-First 与历史 MJS-only 决策退役 | accepted | 2026-12-26 |
| [ADR-0071](./ADR-0071-Kaiwu%E9%A1%B9%E7%9B%AE%E8%87%AA%E6%B2%BB%E8%83%BD%E5%8A%9B%E8%B5%84%E4%BA%A7%E5%8C%96%E4%B8%8EAI-Native%E7%9B%AE%E6%A0%87%E6%9E%B6%E6%9E%84.md) | Kaiwu 项目自治、能力资产化与 AI-Native 软件生产架构 | accepted | 2026-12-26 |
| [ADR-0072](./ADR-0072-Node26%E4%B8%8ETypeScript71%E5%B7%A5%E7%A8%8B%E5%9F%BA%E7%BA%BF.md) | Node 26 Active LTS 与 TypeScript 7.1 工程基线 | accepted | 2026-12-26 |
