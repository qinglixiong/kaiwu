# 历史 ADR 归档

> 状态：archived / 仅历史审计参考，不进入默认上下文，不得作为新施工依据。
> 当前决策见 [`../README.md`](../README.md) 与 [`../../../architecture/最终顶层架构定稿与完整施工总令.md`](../../../architecture/最终顶层架构定稿与完整施工总令.md)。

| 编号 | 标题 | 原状态 | 日期 |
|---|---|---|---|
| [ADR-0001](./ADR-0001-权限内核选Casbin规格重实现.md) | 权限内核选 Casbin 并规格重实现 | accepted |  |
| [ADR-0002](./ADR-0002-cool-admin权限规则内化进D09.md) | cool-admin 权限判定规则内化进 D09 | accepted |  |
| [ADR-0003](./ADR-0003-cool-admin菜单权限模型内化.md) | 内化 cool-admin 菜单权限模型（用户-角色-菜单/按钮）进 D09 | accepted |  |
| [ADR-0004](./ADR-0004-scaffold-master权限与数据范围套.md) | 内化 scaffold-master 权限与数据范围套进 D09（多套并存） | accepted |  |
| [ADR-0005](./ADR-0005-scaffold-master全量补齐codegen日志CRUD可视化.md) | scaffold-master 全量补齐：代码生成器／日志查询／CRUD 守卫／GSAP 可视化／珍珠玻璃还原 | accepted |  |
| [ADR-0006](./ADR-0006-内化落点归位与权限套选型机制.md) | 内化落点归位与权限套选型机制（结构复核方案 C） | accepted |  |
| [ADR-0007](./ADR-0007-分层标准行业对标归位唯一源与入口封装.md) | 分层标准行业对标深度优化：归位判定唯一源＋入口封装 | superseded in part |  |
| [ADR-0008](./ADR-0008-入口封装升级更好线imports原生预防.md) | 入口封装升级更好线：imports 字段原生预防 | accepted |  |
| [ADR-0009](./ADR-0009-cool-admin界面内化为A10独立外观套.md) | cool-admin 界面内化为 A10 独立外观套（表现面补齐） | accepted |  |
| [ADR-0010](./ADR-0010-无头项目全量内化统一mjs栈与保真存档区.md) | 无头项目全量内化：统一 .mjs 栈 + absorbed 保真存档区 | superseded in part |  |
| [ADR-0011](./ADR-0011-无头组件一份资产多框架薄绑定.md) | 无头组件“一份资产 + 多框架薄绑定”（契约 / 纯内核 / 渲染模型 / 宿主绑定 / 生成器） | accepted |  |
| [ADR-0012](./ADR-0012-统一装配与项目层规范.md) | 统一装配与项目层规范（projects/ 一项目一目录 + 根唯一开关 + C05 应用宿主） | deprecated |  |
| [ADR-0013](./ADR-0013-全部可运行资产收编projects标准项目.md) | 全部可运行资产收编 projects/ 标准项目（standalone 运行时 + 验收台项目化 + example 只留证据） | superseded |  |
| [ADR-0014](./ADR-0014-项目壳与外观自选声明及默认套机制.md) | 项目壳与外观自选声明及默认套机制 | accepted |  |
| [ADR-0015](./ADR-0015-多壳项目切换机制.md) | 多壳项目切换机制：同壳无感热切换 + standalone 注入通用切换器 | accepted |  |
| [ADR-0016](./ADR-0016-内化等价重实现规程与逐文件映射账本.md) | 内化＝等价重实现：逐文件映射账本 + 框架转换 + 表现等价验收 | deprecated |  |
| [ADR-0017](./ADR-0017-壳槽位契约与页面模型标准.md) | 壳槽位契约（App Shell Named Slots）与页面模型标准 | accepted |  |
| [ADR-0018](./ADR-0018-组件标准与唯一源.md) | 组件标准与唯一源（Component Manifest + Catalog + Conformance） | accepted |  |
| [ADR-0026](./ADR-0026-S36-J10发布链路加固.md) | S36 J10 发布链路加固：整目录发布与发布清单闭环 | accepted |  |
| [ADR-0027](./ADR-0027-业务装配套资源契约驱动CRUD.md) | 业务装配套：资源契约驱动的全链 CRUD | accepted |  |
| [ADR-0028](./ADR-0028-业务装配套v2能力边界与安全默认.md) | 业务装配套 v2：能力边界与安全默认 | accepted |  |
| [ADR-0029](./ADR-0029-Wave3业务装配套全案与分卡推进.md) | Wave3 业务装配套全案：分卡推进与声明式边界 | deprecated |  |
| [ADR-0030](./ADR-0030-业务装配套可用性底座实现决策.md) | S28 可用性底座实现决策：系统域契约、浏览器运行时与单页体积 | deprecated |  |
| [ADR-0031](./ADR-0031-S29业务闭环实现决策.md) | S29 业务闭环实现决策：跨资源用例、Outbox 自动化与轻量审批 | deprecated |  |
| [ADR-0032](./ADR-0032-S30数据运营实现决策.md) | S30 数据运营实现决策：XLSX/异步导入导出、权限进阶、报表看板与打印 | deprecated |  |
| [ADR-0033](./ADR-0033-S31规模化与智能实现决策.md) | S31 规模化与智能实现决策：契约 DX、AI 操作闭环/MCP、多语言离线、模块组合与 J10 拆包 | deprecated |  |
| [ADR-0034](./ADR-0034-主干整合-main与Wave3业务装配套合并决策.md) | 主干整合：main（S32–S39）× Wave3 业务装配套（S26–S31/S36） | superseded |  |
| [ADR-0035](./ADR-0035-表格标准组件内化与垂直样板.md) | 表格标准组件内化与垂直样板（S42） | accepted |  |
| [ADR-0036](./ADR-0036-验收台派生视图单壳化与组件展台集成.md) | 验收台派生视图单壳化与组件展台集成 | deprecated |  |
| [ADR-0037](./ADR-0037-派生验收项目统一壳与导航片架构.md) | 派生验收项目统一壳与导航片架构 | superseded |  |
| [ADR-0038](./ADR-0038-单派生站点与项目内模块化收口.md) | 单派生站点与项目内模块化收口 | deprecated |  |
| [ADR-0039](./ADR-0039-派生站点内容所有权与上传预算.md) | 派生站点内容所有权与上传预算 | accepted |  |
| [ADR-0040](./ADR-0040-统一开发服务与验收台复用启动.md) | 统一开发服务与验收台复用启动 | accepted |  |
| [ADR-0041](./ADR-0041-独立顶层仓库迁移与上下文端口隔离.md) | 独立顶层仓库迁移与上下文/端口隔离 | accepted |  |
| [ADR-0042](./ADR-0042-活文档机制与生成门禁.md) | 活文档机制：地图、生成器与收尾钩子 | deprecated |  |
| [ADR-0043](./ADR-0043-容器适配器契约与壳接入规程.md) | 容器适配器（Web Component / iframe）契约与壳接入规程 | accepted |  |
| [ADR-0044](./ADR-0044-平台软件目录与系统顶层.md) | 平台软件目录与系统顶层（Software Catalog） | superseded in part |  |
| [ADR-0045](./ADR-0045-平台物理目录按系统顶层迁移.md) | 平台物理目录按系统顶层迁移 | superseded |  |
| [ADR-0046](./ADR-0046-平台加固装配强制术语归一系统门面与脚手架.md) | 平台加固：装配强制、术语归一、系统门面试点与脚手架 | deprecated |  |
| [ADR-0047](./ADR-0047-项目为主体与地基能力选用口径.md) | 项目为主体、地基为可选能力库：口径纠偏与能力选用声明 | accepted |  |
| [ADR-0048](./ADR-0048-平台能力化五层补齐.md) | 平台能力化五层补齐：能力目录 v2、系统门面、真实依赖图、黄金路径配方、交付与运营 | deprecated |  |
| [ADR-0049](./ADR-0049-组件体系收敛统一内核与多宿主薄绑定.md) | 组件体系收敛：单一无头内核、标准门面与多宿主薄绑定 | accepted |  |
| [ADR-0050](./ADR-0050-控制台壳体系统一设计领域互斥与shell-theme双字段.md) | 控制台壳体系统一：设计领域互斥、shell+theme 双字段、三套壳基线等价 | accepted |  |
| [ADR-0051](./ADR-0051-令牌主题四层机制与壳几何归位.md) | 令牌与主题四层机制、主题同构填值与壳几何归位 | accepted |  |
| [ADR-0052](./ADR-0052-部署特性矩阵与可换装契约.md) | 部署特性矩阵与可换装契约 | accepted |  |
| [ADR-0053](./ADR-0053-多壳功能等价契约.md) | 多壳功能等价契约：三层底线、能力预检与热铁盒工作台壳（retiehe） | accepted |  |
| [ADR-0054](./ADR-0054-多壳设置中心与账号外观偏好.md) | 多壳设置中心与账号外观偏好：宿主级共享设置模态框与 settings-center 底线能力 | accepted |  |
| [ADR-0055](./ADR-0055-渲染与数据两轴解耦浏览器运行时为主.md) | 渲染与数据两轴解耦：浏览器运行时为主、服务端降为可选（SSR 非必需）【讨论稿】 | proposed |  |
| [ADR-0056](./ADR-0056-跨端响应式唯一契约设置中心全量对标与内化分轨.md) | 跨端响应式唯一契约、设置中心全量对标与内化分轨 | accepted |  |
| [ADR-0057](./ADR-0057-标准行容器与表格固定格式.md) | 标准行容器与表格固定格式 | accepted |  |
| [ADR-0058](./ADR-0058-驾驶舱主题基线还原与视觉基线锁定.md) | 驾驶舱主题基线还原与视觉基线锁定 | accepted |  |
| [ADR-0059](./ADR-0059-标准Select门户浮层与分页下拉系统修复.md) | 标准 Select 门户浮层与分页下拉系统修复 | accepted |  |
| [ADR-0060](./ADR-0060-统一浮层基础层与标准浮层组件全量治理.md) | 统一浮层基础层与标准浮层组件全量治理 | accepted |  |
| [ADR-0061](./ADR-0061-壳内局部导航协议与首屏性能收口.md) | 壳内局部导航协议与首屏性能收口 | accepted |  |
| [ADR-0062](./ADR-0062-平台资产三级封顶与设计资产竖切试点.md) | 平台资产三级封顶组织轴与设计资产竖切试点 | accepted |  |
| [ADR-0063](./ADR-0063-形态过渡门禁同步改写与AHA豁免口径.md) | 形态过渡门禁同步改写与 AHA 豁免口径 | accepted |  |
