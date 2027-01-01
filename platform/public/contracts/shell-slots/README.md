# shell-slots — 标准语义槽位与布局绑定契约

`kaiwu.shell-slots/4` 定义 Kaiwu 应用外壳的**固定语义槽位词典**、**布局声明**与**切换预检**。它解决的是“槽位放什么语义内容”与“布局把槽位放在哪个物理区域、以什么形态呈现”分离的问题。

## 核心模型

1. **语义槽位固定**：16 个槽位（`project-switcher` / `brand` / `search` / `notifications` / `help` / `settings` / `user-menu` / `overlay` / `primary-nav` / `secondary-nav` / `topbar` / `tabs` / `page-header` / `main` / `detail-panel` / `footer`）跨项目、跨布局使用同一名称与同一语义。`primary-nav` 永远是主导航树，不叫 `rail`；`rail` 只是某套布局的物理区域名。
2. **区只声明物理事实**：外壳声明自己的 `regions`（例如 `side`、`header`、`tabstrip`、`content`、`bottom`、`overlay`、`drawer`），每个区只说三件物理事实：`axis`（`row` 横带 / `column` 竖条）、`scroll`（`page` 随页滚 / `region` 自己滚）、`sticky`（`top` 钉上沿 / `bottom` 钉下沿，不写就随内容滚走），必要时再加 `safeArea`。**区不声明自己是侧栏、顶栏还是底栏**：那是布局标签，会把槽位的成形规则写死在某一套壳上。槽位长成什么样只由「区的走向 + 区的尺寸 + 这个容器在文档流里的序位」算出来，所以同一个槽位落进任何外壳都按同一套规则成形。`sticky` 只负责整页滚时钉不钉住，不再参与形态判定。
3. **绑定由布局声明**：每个 `provided` 槽位用 `binding` 声明落点：`{ region, presentation, anchor, order? }`，可按 `desktop` / `tablet` / `mobile` 覆盖 `default`。`anchor` 是活样例 DOM 的 `data-kw-slot` 标记值（默认等于槽位 id，一个节点可承载多个槽位），由平台外壳装配时打标，`validateShellLayout` 强制 `provided` 槽位的 `binding.default.anchor` 齐备；资产中心据此直接定位槽位，不再手写第二份选择器字典。同一个 `primary-nav` 可以在五区布局中绑定到 `side / side-panel`，在顶栏布局中绑定到 `header / menubar`，在手机断点绑定到 `drawer / drawer-list`；业务模块与页面只贡献同一份导航树语义模型，不感知具体落点与形态。
4. **能力状态显式**：每个槽位与固定壳能力必须声明 `provided` / `degraded` / `unsupported`。`degraded` 必须给出 `target` 与 `mode`，且最终解析到 `provided`；不得静默降级。平台底线槽位（`BASELINE_SLOTS`）与底线能力（`BASELINE_FEATURES`）不允许最终落到 `unsupported`。
5. **切换预检**：`preflightShellSwitch(targetLayout, profile)` 按项目页面声明的 `requires` / `requiresFeatures` 校验目标布局，不满足时返回 `unsupported-slot` / `unsupported-feature` 等明确诊断；显式降级出现在 `warnings` 中。

6. **容器序位是布局事实**：形态可以声明自己只适用于文档流首个 / 末个容器（`ordinal`）。序位由当前档 `grid.areas` 按行优先、行内按列扫描派生，容器首次出现的格子即位置；跨多格只算一次，只有一个容器时它既是首个也是末个。序位不看 `regions` 的候选池声明顺序，也不看区 id 或显示名，只回答「这个形态能不能进候选集」——顺序仍由形态清单决定，不构成第二套排序。

7. **主内容区是平台硬约束**：应用只认一个 `main` 位置。所以每套外壳的 `main` 必须 `provided`、各断点必须落在同一个区，且那个区必须 `scroll=region`（自己滚）、不得 `sticky`、不得 `safeArea`。换任何一套外壳，应用的渲染位置和滚动行为都一致，应用代码不需要知道当前是哪套壳。

## 能力契约：形态能兑现什么、应用要保住什么

空间够不够只回答「装不装得下」，不回答「功能还在不在」。一个 48px 图标轨在空间上装得下主导航，但它只能给一级入口；应用要求多级导航时，选它就是**静默丢能力**。所以能力单独一层，三处声明，职责不重叠：

| 声明 | 属于谁 | 只回答 |
| --- | --- | --- |
| `provides` | 平台形态 | 这个形态按真实交互实现能兑现哪些能力 |
| `requires` | 应用（按槽位） | 这个槽位必须保住哪些能力；**默认空，旧应用行为逐项不变** |
| `allow` | 应用（按槽位） | 明确授权放弃某项能力，并指定只允许退到哪个形态 |

- 能力标识：平台公共能力固定用 `interaction.<域>.<动作>`（`SHELL_INTERACTION_CAPABILITIES`，语义由平台定义）；应用自有能力用 `app.<产品>.<名称>`，必须先在 `ShellProjectProfile.capabilities` 里登记。平台**不解释**应用能力的业务含义，但仍按标识做精确覆盖比对——**登记过不等于形态提供了**。
- 能力是候选资格，不是偏好：不兑现要求的形态先出局（轨迹记 `capability`），顺序仍由形态清单决定，因此不产生第四套排序。
- 授权降级必须写清放弃了什么、依据哪条授权（`ShellPresentationChoice.granted`）；没有授权又没有任何形态兑现要求时，求值当场报错，不留到运行时。
- 与既有预检的分工：`preflightShellSwitch` 回答「这套外壳整体有没有这项功能」，能力契约回答「这个槽位此刻的形态能不能兑现」。两层不重复，也不互相替代。

### 现有 12 个 `SHELL_FEATURES` 的语义盘点

`feature` 这个词此前同时装了三种概念，迁移引用前先分类（本版不改常量，只定归属）：

| 概念 | 条目 | 去留 |
| --- | --- | --- |
| 真实能力 | `theme-toggle`、`keyboard-shortcuts`、`motion-reduce` | 后续迁进 `interaction.*`；`settings-center` 属「有设置中心」这类整体功能，留在预检、不冒充交互能力 |
| 呈现方式 | `rail-collapse`、`drawer`、`right-overlay`、`dock-bar`、`flush-layout` | 不属于能力，归资产标签 |
| 槽位 / 结构名 | `tabs`、`project-switcher`、`bottom-status` | 不是能力，归既有槽位与区结构引用 |

判据只有一句：**能不能被独立判断「有 / 没有」**。`supports-sidebar`、`drawer`、`tabs` 这类说的是「长什么样」或「叫什么」，永远不算能力。

## 公开接口

- 词典：`SHELL_SLOT_IDS`、`SHELL_SLOT_DEFINITIONS`、`SHELL_GROUP_DEFINITIONS`、`BASELINE_SLOTS`、`SHELL_FEATURES`、`BASELINE_FEATURES`、`SHELL_BREAKPOINTS`、`SHELL_REGION_ROLES`、`SHELL_REGION_ROLE_PLACEMENT`、`SHELL_SLOT_ANCHOR_ATTRIBUTE`
- 类型：`ShellLayoutDeclaration`、`ShellRegionDefinition`、`ShellSlotCapability`、`ShellSlotBinding`、`ShellSlotPlacement`、`ShellFeatureCapability`、`ShellProjectProfile`、`ShellPageRequirement`
- 纯函数：`validateShellLayout`、`resolveShellSlot`、`placementFor`、`slotsInRegion`、`preflightShellSwitch`、`slotAnchorSelector`、`presentationChoiceFor`、`validateSlotCapabilities`

## 最小布局声明示例

```json
{
  "schema": "kaiwu.shell-slots/2",
  "layout": "topnav",
  "version": "0.1.0",
  "title": "顶栏 + 内容区布局",
  "regions": [
    { "id": "header", "label": "顶栏带", "axis": "row", "sticky": "top" },
    { "id": "content", "label": "内容区", "axis": "row", "scroll": "region" },
    { "id": "overlay", "label": "浮层区", "axis": "row" }
  ],
  "slots": {
    "primary-nav": { "state": "provided", "binding": { "default": { "region": "header", "presentation": "menubar" } } },
    "topbar": { "state": "provided", "binding": { "default": { "region": "header", "presentation": "action-band", "order": 20 } } },
    "main": { "state": "provided", "binding": { "default": { "region": "content", "presentation": "page-body" } } }
  }
}
```

完整声明必须覆盖全部 16 个槽位与 12 个壳能力；实际示例见 `platform/frontend/shells/implementations/console/appearance/capabilities.json`（五区布局）与 `platform/frontend/shells/implementations/topnav/appearance/capabilities.json`（顶栏 + 内容区布局）。

## 边界

- 本包只含纯数据、校验与预检，不依赖 DOM、Node、框架或任何具体布局/后端适配器。
- 布局负责呈现形态，但槽位语义载荷归业务与契约定义；页面不得把布局专属 HTML 结构当作跨布局接口。
- 契约包可整体移除；前端布局若消费本契约，应在自身 README 声明依赖并由平台组合根注入。
## 槽位求值

同一份声明、同一份输入，落位与形态只有一处结论。

- `evaluateSlots(layout, breakpoint, algorithmId, requirements?)` 是唯一求值入口：先用 `scopedLayoutFor` 按本档 `grid.areas` 里实际出现的容器收窄，再做能力过滤、容器序位、形态选择与降级，逐槽给出 `region` / `outcome`（`chosen` 或 `infeasible`）/ `rejected` / `spaceCertainty` / `feasibility` / `granted`。挂载方式与承载位不在结果里重复写，一律由 `presentedOf()` 回形态表读。
- 装配（`createPartitionModel`）、单套预览、资产总览与详情页都消费这一份结果。预览可以额外展示排除轨迹与被迫承载，但不得自建判断规则，也不得为预览另写一套简化求值。
- 没在本档出现的区不参与分配；它名下的槽位由承载位接管，并如实标成「被迫收进承载位」，不假装它装得下。

## 资产诊断

一条命令说清「哪些组合有问题、属于哪一类、该谁修」，而不是只报一个失败数字。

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
| `schema-invalid` | 声明不合法（未知区、重复区、绑定缺失、钉了没有的形态） | 加载校验 + 静态检查 |
| `no-viable-presentation` | 这个槽位连一个同方向的形态都没有（契约直接抛错） | 求值（逐槽） |
| `entry-shortfall` | 有入口形态，且入口经非尺寸过滤后仍在，但入口自己就放不下 | 求值 + 几何 |
| `unhostable` | 没有入口形态，就地形态也全部因几何失败：这个容器里没有属于它的形状 | 求值 + 几何 |
| `space-short-unclassified` | 放不下，但成因不归上面两类（今天为零，不许拿来冒充） | 求值 + 几何 |
| `authorized-degradation` | 应用写了放弃授权，求值确实带着 `granted` 退到了授权目标 | 应用声明 + 求值 |
| `absent-in-layout` | 收窄前有落区，这一档求值不到 | 原始声明 + 收窄结果 |
| `drawer-budget-unknown` | 落在抽屉区，而抽屉预算未知 | 几何 |
| `capability-uncovered` | 能力要求没有声明方，或声明降级未在求值时兑现 | 应用声明 + 接线 |
| `surface-unverified` | 入口形态声明了承载位，却没声明承载位里完整内容的最低可用尺寸 | 声明完整性 |

前七条按「一个事件只有一个主分类」互斥计数；`absent-in-layout` / `drawer-budget-unknown` / `capability-uncovered` 各管一件事；`surface-unverified` 是提示，不是违约。

**`verdict` 只有一个值**：`authorized-degradation`。它表示这条降级有应用写下的放弃授权作依据。其余情况一律没有 `verdict`：声明里写了 `degradation.target` 不等于这条链在本档接上了（那是 `absent-in-layout` 的 `binding-mismatch` 说的），几何上装不下也不等于被授权强用。

**`absent-in-layout` 的五个子类**：`region-absent-from-algorithm`（这套布局从不使用该容器）、`collapsed-to-drawer`（容器还在，改了承载方式）、`binding-mismatch`（声明指向本档画不出的容器）、`family-inherited`（族级声明，被档级收窄过滤）、`derived-fallback`（被过滤后由推导重新落位）。四者语义不同，不能统称「缺席」。

**替代落区证据**（判「这里放不了、别处放得下」的依据）三条边界：主内容区只接受触发形态（与求值同一口径）、预算未知的区不算装得下、只问本档真正出现的容器。它只作证据附在条目里，不参与主分类——这两件事必须分开。

**抽屉预算**：`MAX_SAFE_INTEGER` 是「预算未知」的哨兵，不是真实尺寸。落在这种区里的形态一律标 `budgetKnown=false`；若它比兜底形态更丰富，再加 `overOptimistic`——表示未经真实空间验证，不是验证通过。

**能力三计数**：`declaredRequirements`（应用声明了几条要求）、`runtimeWired`（生产求值路径是否接入）、`declaredDegraded` / `runtimeGranted`（声明层降级与求值层授权降级，两套语义分开记）。`declaredDegraded` 按**每套算法的有效声明**统计（档级覆盖优先、没覆盖才回落族级），同一族级降级会在多套算法里各算一次，所以另给 `declaredDegradedDistinctSlots` 与 `declaredDegradedByAlgorithm`，别把「按算法计数」读成「多少个不同槽位」。声明层 `degraded` 不等于运行时 `granted`；`runtimeGranted` 为 `null` 表示有档求值失败、这个数不可得，不补 0。

**降级声明按本档读**：`degradation` 属于整套能力，档级覆盖会连它一起覆盖。诊断只按本次算法读，不拿默认档顶替；目标槽位在本档求值结果里不存在，就算不上兑现。

**边界**：诊断只解释结论，不改资产、不动形态下限、不碰 `regionTrackBudget`。加载复用 `platform/app/shell.ts`：它返回的 `failure` 标明失败发生在哪一层——`read`/`parse`/`algorithm`/`adapter` 还没读到声明就断了，记为 `loader-failure`；只有 `declaration`（读到之后校验不通过、目录与声明 id 不符）才记 `schema-invalid`。`form.json` 坏 JSON 与算法文件坏 JSON 同一口径，都在加载层。诊断器不补文件系统校验。每条结论带 `repairOwner`（`loader` / `asset` / `evaluation-geometry` / `runtime-wiring` / `application`），报告按归属分开计数，避免把求值缺陷或加载中断算到资产头上。

## 断点与迟滞

断点不是一组人手填的数字，是「这套布局自己装不装得下」的结论。

- **最小可用宽**：`Σ 轨道基础尺寸 + 栅格间距`。轨道口径与 `resolveLayoutTracks` 共用 `baseOf`（`minTracksSize`），不另写一套加法。29 套里最大是 atlassian 960、vs-code 668、jira 640。
- **判定**：从宽到窄找第一个装得下的档，等于宽算装得下。平板档没有独立轨道时与桌面同宽，所以当前实际只有「桌面 / 单列」两档；哪天某套声明了 tablet 轨道，它会自动接管这两档之间的宽度。
- **迟滞只保护恢复方向**：缩小零延迟（延迟换来的就是溢出），放大要越过目标档最小宽再加一个迟滞带。迟滞带当前是候选值 `SHELL_BREAKPOINT_HYSTERESIS_PX`，由真实抖动实测后定稿，只有这一处定义。
- **测量对象**是宿主 content box（`ResizeObserver.contentRect.width`），不是 `window.innerWidth`：窗口不动、侧栏拖动、父级布局变化同样会触发。宽 0 视为未测量。
- **未测量是真实状态**：`viewport.width` 与 `breakpoint` 同时为 `null`，客户端渲染占位等第一次非零测量。不许为了类型方便把未测量写成 desktop。
- **首屏**：服务端骨架不宣称自己的档位（不输出 `data-kw-breakpoint`），只带 `data-kw-min-width`；页面壳在首帧前量一次宿主宽，装不下就把骨架藏起来，由客户端按实测宽接管，够宽则保留（此时服务端与客户端结果一致，不闪）。
- **状态归属**：每个外壳实例一份当前档，由 `ShellClientController` 持有；不写用户偏好、不进服务端求值、不跨实例共享。
