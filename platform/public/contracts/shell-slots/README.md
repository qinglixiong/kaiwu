# shell-slots — 标准语义槽位、外壳声明与布局落区

`kaiwu.shell-slots/5` 定义三件事：**固定语义槽位词典**、**外壳声明（有哪几个容器、能力上允许哪些槽位）**、
**一套布局档把哪个槽位放进哪个容器**。三层各说各的，谁都不许替别人回答。

## 三层分工

| 层 | 文件 | 只说 |
| --- | --- | --- |
| 外壳 | `shells/forms/<id>/form.json` | 这套壳有哪几个常驻容器（`regions`，候选位池）、能力上支持哪些槽位（`slots[].state`）、窄档用哪个承载位（`surfaces`） |
| 布局档 | `shells/forms/<id>/layouts/<档>.json` | 这一档哪几个容器出现、各自几何、**哪个是主内容区**（`mainContainer`）、**每个容器按顺序收哪些槽位**（`containers`）、这一档谁顶替谁（`degraded`） |
| 槽位定义 | 本包 | 这个能力在给定空间里长什么样、尺寸下限多少、要求哪些能力 |

落区放在布局档，是因为「能放哪」只在外壳和这一档几何都确定之后才存在：同一个搜索槽位在 VS Code 档落菜单栏、
在工作台档落工具栏，槽位定义一个字都不用改。槽位不认识外壳，也不认识自己是第几个容器。

合并由 `placementsFrom(source)` 一份实现完成，应用加载、资产投影、逐档求值都调它——三处各写一份就是三个答案。

## 核心模型

1. **语义槽位固定**：16 个槽位（`project-switcher` / `brand` / `search` / `notifications` / `help` / `settings` / `user-menu` / `overlay` / `primary-nav` / `secondary-nav` / `topbar` / `tabs` / `page-header` / `main` / `detail-panel` / `footer`）跨项目、跨布局使用同一名称与同一语义。`primary-nav` 永远是主导航树，不叫 `rail`；`rail` 只是某套布局的物理容器名。
2. **容器只声明物理事实**：每个容器只说 `axis`（`row` 横带 / `column` 竖条）、`scroll`（`page` 随页滚 / `region` 自己滚）、`sticky`（`top` 钉上沿 / `bottom` 钉下沿）、`safeArea`。**容器不声明自己是侧栏、顶栏还是底栏**：那是布局标签，会把槽位成形规则写死在某一套壳上。槽位长成什么样只由「容器走向 + 容器尺寸 + 这个容器在文档流里的序位」算出来。
3. **落区只由布局档声明**：档里 `containers[<容器>]` 是有序数组，数组下标就是区内顺序（`order = index + 1`），每条可带 `section`（`leading` / `body` / `trailing`）、`anchor`（活样例 DOM 的 `data-kw-slot` 标记值，缺省等于槽位 id）、`presentation`（钉住必须用哪个形态）。装配时打标，资产中心据此定位槽位，不再手写第二套选择器字典。
4. **断点不改落区**：`ShellSlotBinding` 只有 `default`，没有 `desktop` / `tablet` / `mobile`。要换落区就换一套布局档；窄档要收起来就把容器写进 `surfaces`。断点只决定档位与尺寸，不决定槽位去哪。
5. **能力状态显式**：每个槽位与固定壳能力必须声明 `provided` / `degraded` / `unsupported`。`degraded` 必须给出 `target` 与 `mode`（`replace` / `inline`），且最终解析到 `provided`；不得静默降级。平台底线槽位（`BASELINE_SLOTS`）与底线能力（`BASELINE_FEATURES`）不允许最终落到 `unsupported`。
6. **主内容区是布局的显式声明**：每档必须写 `mainContainer`，且必须是这一档画得出的容器；`main` 槽位若落了位置，必须落在这个容器。运行时不再「按面积最大自动选主内容区」——面积只作静态校验依据。主内容区不分配通用槽位：通用槽位只落其余容器。
7. **容器序位是布局事实**：形态可以声明自己只适用于文档流首个 / 末个容器（`ordinal`）。序位由当前档 `grid.areas` 按行优先、行内按列扫描派生；跨多格只算一次，只有一个容器时它既是首个也是末个。序位只回答「这个形态能不能进候选集」——顺序仍由形态清单决定，不构成第二套排序。
8. **能力状态与呈现形态分开**：`degraded` 说「这个能力由谁顶替」，形态说「这个槽位在给定空间里长什么样」。两者不互相推导。

## 能力契约：形态能兑现什么、应用要保住什么

空间够不够只回答「装不装得下」，不回答「功能还在不在」。一个 48px 图标轨在空间上装得下主导航，但它只能给一级入口；应用要求多级导航时，选它就是**静默丢能力**。所以能力单独一层，三处声明，职责不重叠：

| 声明 | 属于谁 | 只回答 |
| --- | --- | --- |
| `provides` | 平台形态 | 这个形态按真实交互实现能兑现哪些能力 |
| `requires` | 应用（按槽位） | 这个槽位必须保住哪些能力；**默认空，旧应用行为逐项不变** |
| `allow` | 应用（按槽位） | 明确授权放弃某项能力，并指定只允许退到哪个形态 |

- 能力标识：平台公共能力固定用 `interaction.<域>.<动作>`（`SHELL_INTERACTION_CAPABILITIES`）；应用自有能力用 `app.<产品>.<名称>`，必须先在 `ShellProjectProfile.capabilities` 里登记。平台**不解释**应用能力的业务含义，但仍按标识做精确覆盖比对——**登记过不等于形态提供了**。
- 能力是候选资格，不是偏好：不兑现要求的形态先出局（轨迹记 `capability`），顺序仍由形态清单决定，因此不产生第四套排序。
- 授权降级必须写清放弃了什么、依据哪条授权（`ShellPresentationChoice.granted`）；没有授权又没有任何形态兑现要求时，求值当场报错，不留到运行时。
- 与既有预检的分工：`preflightShellSwitch` 回答「这套外壳整体有没有这项功能」，能力契约回答「这个槽位此刻的形态能不能兑现」。两层不重复，也不互相替代。

### 现有 12 个 `SHELL_FEATURES` 的语义盘点

| 概念 | 条目 | 去留 |
| --- | --- | --- |
| 真实能力 | `theme-toggle`、`keyboard-shortcuts`、`motion-reduce` | 后续迁进 `interaction.*`；`settings-center` 属「有设置中心」这类整体功能，留在预检、不冒充交互能力 |
| 呈现方式 | `rail-collapse`、`drawer`、`right-overlay`、`dock-bar`、`flush-layout` | 不属于能力，归资产标签 |
| 槽位 / 结构名 | `tabs`、`project-switcher`、`bottom-status` | 不是能力，归既有槽位与容器结构引用 |

判据只有一句：**能不能被独立判断「有 / 没有」**。`supports-sidebar`、`drawer`、`tabs` 这类说的是「长什么样」或「叫什么」，永远不算能力。

## 公开接口

- 词典：`SHELL_SLOT_IDS`、`SHELL_SLOT_DEFINITIONS`、`SHELL_GROUP_DEFINITIONS`、`BASELINE_SLOTS`、`SHELL_FEATURES`、`BASELINE_FEATURES`、`SHELL_BREAKPOINTS`、`SHELL_SLOT_SECTIONS`、`SHELL_SLOT_ANCHOR_ATTRIBUTE`
- 类型：`ShellLayoutDeclaration`（合并后的完整声明）、`ShellFormDeclaration`（磁盘上的外壳声明，无落区）、`ShellPlacementSource`（布局档里跟落区有关的那部分）、`ShellRegionDefinition`、`ShellSlotCapability`、`ShellSlotBinding`、`ShellSlotPlacement`、`ShellFeatureCapability`、`ShellProjectProfile`、`ShellPageRequirement`
- 纯函数：`validateShellForm`（磁盘形状）、`validateShellLayout`（合并后形状）、`placementsFrom`、`withLayoutPlacements`、`resolveShellSlot`、`placementFor`、`slotsInRegion`、`preflightShellSwitch`、`slotAnchorSelector`、`presentationChoiceFor`、`validateSlotCapabilities`

## 最小声明示例

外壳（`form.json`）：只说容器与能力。

```json
{
  "schema": "kaiwu.shell-slots/5",
  "layout": "region-2",
  "version": "0.1.0",
  "title": "侧栏 + 内容区",
  "regions": [
    { "id": "side", "label": "侧栏", "axis": "column" },
    { "id": "content", "label": "内容区", "axis": "row", "scroll": "region" }
  ],
  "slots": {
    "primary-nav": { "state": "provided" },
    "main": { "state": "provided" },
    "brand": { "state": "degraded" }
  },
  "features": { "tabs": { "state": "unsupported" } },
  "layouts": ["jira"],
  "defaultLayout": "jira"
}
```

布局档（`layouts/jira.json`）：说这一档怎么摆、主内容区是谁、每个容器收谁。

```json
{
  "schema": "kaiwu.shell-layout/2",
  "id": "jira",
  "mainContainer": "content",
  "containers": {
    "side": [{ "slot": "project-switcher", "section": "leading" }, { "slot": "primary-nav" }, { "slot": "user-menu", "section": "trailing" }],
    "content": [{ "slot": "main" }]
  },
  "degraded": { "brand": { "target": "project-switcher", "mode": "replace" } }
}
```

合并后 `slots.brand.state === 'degraded'`、`slots.primary-nav.binding.default === { region: 'side', order: 2, anchor: 'primary-nav' }`。实际资产见 `platform/frontend/shells/forms/region-{1..6}/`。

## 边界

- 本包只含纯数据、校验与预检，不依赖 DOM、Node、框架或任何具体布局/后端适配器。
- 布局负责呈现形态，但槽位语义载荷归业务与契约定义；页面不得把布局专属 HTML 结构当作跨布局接口。
- 契约包可整体移除；前端布局若消费本契约，应在自身 README 声明依赖并由平台组合根注入。

## 槽位求值

同一份声明、同一份输入，落位与形态只有一处结论。

- `evaluateSlots(layout, breakpoint, algorithmId, requirements?)` 是唯一求值入口：先用 `scopedLayoutFor` 按本档 `grid.areas` 里实际出现的容器收窄，再从这一档的 `layoutSlots[algorithmId]` 读落区，做能力过滤、容器序位、形态选择与降级，逐槽给出 `region` / `outcome`（`chosen` 或 `infeasible`）/ `rejected` / `spaceCertainty` / `feasibility` / `granted`。挂载方式与承载位不在结果里重复写，一律由 `presentedOf()` 回形态表读。
- 装配（`createPartitionModel`）、单套预览、资产总览与详情页都消费这一份结果。预览可以额外展示排除轨迹与承接方式，但不得自建判断规则，也不得为预览另写一套简化求值。
- 档里没列的槽位这一档就没有位置：不会回落到族级，也不会被推导挪到别处。它名下的能力由承载位接管时如实标成「被迫收进承载位」，不假装它装得下。

## 资产诊断

```
node platform/tools/check-shell-assets.ts            # 全量
node platform/tools/check-shell-assets.ts --family region-6
node platform/tools/check-shell-assets.ts --json     # 机读
```

按需只读，不进 npm scripts、不进 CI。判定全在 `diagnosis.ts`：它调用 `evaluateSlots`、`regionTrackBudget`、`presentationChoiceFor`，不复制形态筛选、候选排序与落区推导，因此不会成为第二个求值器。每条结论都同时保留原始声明、这份布局的实际几何与最终求值三层证据。

**十一条 `code`**

| code | 含义 | 证据层 |
| --- | --- | --- |
| `loader-failure` | 读取或解析阶段就断了（文件读不到、JSON 坏、算法缺失） | 加载 |
| `schema-invalid` | 声明不合法（未知容器、重复容器、落区缺容器、钉了没有的形态） | 加载校验 + 静态检查 |
| `no-viable-presentation` | 这个槽位连一个同方向的形态都没有（契约直接抛错） | 求值（逐槽） |
| `entry-shortfall` | 有入口形态，且入口经非尺寸过滤后仍在，但入口自己就放不下 | 求值 + 几何 |
| `unhostable` | 没有入口形态，就地形态也全部因几何失败：这个容器里没有属于它的形状 | 求值 + 几何 |
| `space-short-unclassified` | 放不下，但成因不归上面两类（今天为零，不许拿来冒充） | 求值 + 几何 |
| `authorized-degradation` | 应用写了放弃授权，求值确实带着 `granted` 退到了授权目标 | 应用声明 + 求值 |
| `absent-in-layout` | 判到落区了却没落位，或落位与声明不一致 | 原始声明 + 收窄结果 |
| `drawer-budget-unknown` | 落在承载位，而该承载位算不出盒子（今天为零：抽屉盒子已由 `SHELL_DRAWER_BOX` 声明） | 几何 |
| `capability-uncovered` | 能力要求没有声明方，或声明降级未在求值时兑现 | 应用声明 + 接线 |
| `surface-unverified` | 入口形态声明了承载位，却没声明承载位里完整内容的最低可用尺寸 | 声明完整性 |

前七条按「一个事件只有一个主分类」互斥计数；`absent-in-layout` / `drawer-budget-unknown` / `capability-uncovered` 各管一件事；`surface-unverified` 是提示，不是违约。

**`verdict` 只有一个值**：`authorized-degradation`。它表示这条降级有应用写下的放弃授权作依据。其余情况一律没有 `verdict`：声明里写了 `degradation.target` 不等于这条链在本档接上了，几何上装不下也不等于被授权强用。

**`absent-in-layout` 的 `reason` 四态**（修法完全不同，所以分开说）：

| reason | 意思 | 该谁修 |
| --- | --- | --- |
| `region-not-in-layout` | 这一档的 `containers` 指向这套外壳从不画出的容器 | 资产：改声明 |
| `collapsed-to-drawer` | 容器还在，但这一档把它收进了承载位 | 资产：确认承载位行为 |
| `region-absent-at-breakpoint` | 这个断点的派生几何里没有这个容器（例如窄屏单列把侧栏收掉） | 资产：补窄档形态，或把容器收进承载位 |
| `evaluation-differs-from-declaration` | 声明一个区、求值落在另一个区（error） | 求值层：落区只有一个来源，读到两个就是 bug |

**替代落区证据**（判「这里放不了、别处放得下」的依据）三条边界：主内容区只接受触发形态（与求值同一口径）、预算未知的区不算装得下、只问本档真正出现的容器。它只作证据附在条目里，不参与主分类。

**抽屉预算**：抽屉不在栅格里，没有轨道可读，所以它的预算来自承载位自己的盒子——`SHELL_DRAWER_BOX`（宽 `min(280, 84%)`、高满壳减上下各 4px），`surfaceBudgetOf()` 按参考视口算出 `{ width, height }`。数字取自 `appearance/shell.css` 的 `.kw-pt-drawer` 实测值，两边由 `partition/tests/mobile-carrying.test.ts` 双向锁住，任何一处单独改都会红。

`MAX_SAFE_INTEGER` 仍是「预算未知」的哨兵，不是真实尺寸，只在承载位拿不出盒子时出现（今天为零）。落在这种区里的形态标 `budgetKnown=false`；若它比兜底形态更丰富，再加 `overOptimistic`——表示未经真实空间验证，不是验证通过。**不许为了让报告难看就给它填一个好看的数**：盒子拿不到就是拿不到。

**能力三计数**：`declaredRequirements`、`runtimeWired`、`declaredDegraded` / `runtimeGranted` 分开记。`declaredDegraded` 按**每套算法的有效声明**统计（只读本档 `degraded`，不回落族级），同一族会在多套算法里各算一次，所以另给 `declaredDegradedDistinctSlots` 与 `declaredDegradedByAlgorithm`。`runtimeGranted` 为 `null` 表示有档求值失败、这个数不可得，不补 0。

**边界**：诊断只解释结论，不改资产、不动形态下限、不碰 `regionTrackBudget`。加载复用 `platform/app/shell.ts`：`failure` 标明失败层——`read`/`parse`/`algorithm`/`adapter` 记为 `loader-failure`；只有 `declaration`（读到之后校验不通过）才记 `schema-invalid`。诊断器不补文件系统校验。每条结论带 `repairOwner`（`loader` / `asset` / `evaluation-geometry` / `runtime-wiring` / `application`），报告按归属分开计数。

## 断点与迟滞

断点决定「用哪一档几何」，不决定槽位落在哪。落区全在本档 `containers` 里，窄档缺容器就是缺容器，不由断点改派。

- **最小可用宽**：`Σ 轨道基础尺寸 + 栅格间距`。轨道口径与 `resolveLayoutTracks` 共用 `baseOf`（`minTracksSize`），不另写一套加法。29 套里最大是 atlassian 960、vs-code 668、jira 640。
- **判定**：从宽到窄找第一个装得下的档，等于宽算装得下。平板档没有独立轨道时与桌面同宽，所以当前实际只有「桌面 / 单列」两档。
- **迟滞只保护恢复方向**：缩小零延迟，放大要越过目标档最小宽再加一个迟滞带（`SHELL_BREAKPOINT_HYSTERESIS_PX`，实测后定稿，只有这一处定义）。
- **测量对象**是宿主 content box（`ResizeObserver.contentRect.width`），不是 `window.innerWidth`。宽 0 视为未测量。
- **未测量是真实状态**：`viewport.width` 与 `breakpoint` 同时为 `null`，客户端渲染占位等第一次非零测量。不许为了类型方便把未测量写成 desktop。
- **首屏**：服务端骨架不宣称自己的档位（不输出 `data-kw-breakpoint`），只带 `data-kw-min-width`；页面壳在首帧前量一次宿主宽，装不下就把骨架藏起来，由客户端按实测宽接管。
- **状态归属**：每个外壳实例一份当前档，由 `ShellClientController` 持有；不写用户偏好、不进服务端求值、不跨实例共享。
