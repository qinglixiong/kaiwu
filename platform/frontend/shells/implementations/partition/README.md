# 分区外壳（partition）

外壳按**容器数**分族（`region-1` … `region-6`）：一族声明「可以用哪些容器位」，一族底下的每套布局说「这次真正出现哪几个、各在哪、多宽、谁吃剩余」。加一套布局＝补一个 `layouts/<名字>.json`，外壳与渲染代码都不动。

## 六族与布局

| 族 | 容器位池 | 布局 |
|---|---|---|
| `region-1` | 内容 | `standard` |
| `region-2` | 侧栏 / 图标条 / 顶栏 / 内容 | `ant-pro` 208、`mui-drawer` 240、`vs-code-explorer` 300、`jira` 320（侧栏）；`vs-code-activity` 48（图标条）；`carbon` 48、`atlassian` 56、`github` 64（顶栏） |
| `region-3` | 上述 + 侧面板 / 页签 / 底栏 | `ant-pro`、`atlassian`、`github`、`jira`、`vs-code`、`mui-bottom-nav` |
| `region-4` | 上述 + 停靠面板 / 状态栏 | `ant-pro`、`atlassian`、`github`、`jira`、`vs-code` |
| `region-5` | 上述 | `standard`（驾驶舱 232/48/40/24）、`compact`（192/44/36/24）、`vs-code`、`jira`、`ant-pro` |
| `region-6` | 上述 + 菜单栏 / 工具栏 | `standard`（工作台 36/48/40/240/28）、`compact`、`vs-code` |

布局名就是对标对象，不用「紧凑/标准/宽敞」这类形容词。`standard` / `compact` 只留给驾驶舱与工作台这两个自家调好的排布——它们的数是被验收过的，不改名也不挪值。

## 判定口径

- **外壳 = 有几个容器位**（`form.json` 的 `regions`）。容器位只有十一类：菜单栏 `menu`、工具栏 `toolbar`、顶栏 `header`、页签 `tabstrip`、图标条 `rail`、侧栏 `side`、侧面板 `panel`、内容 `content`、停靠面板 `dock`、底栏 `footer`、状态栏 `bottom`。
- **布局 = 这次哪几个出现**（`layouts/<名字>.json` 的 `grid.areas` + 轨道）。装配时把区集合收窄成本次真正出现的区，指向没画出来的容器的槽位声明失效、退回推导——否则槽位会被绑在空容器上。
- **能不能收起、收进抽屉还是浮层**不归布局管，是槽位与承载位的事。

## 尺寸取值

每个数要么是成熟设计系统的实际值，要么是驾驶舱调好的实测值。**外壳之间不互相看齐**：一套外壳用哪套值是产品决定，控制台的 48 不因为别的族写 56 就得改。

| 部件（区） | 取值 | 出处 |
|---|---|---|
| 顶栏 `header` | 64 / 56 / 48 / 44 / 32 | GitHub 64、Atlassian 56、Carbon 48；驾驶舱 48（紧凑 44）；32 为窄端标题带 |
| 菜单栏 `menu` | 36 / 32 / 30 | VS Code 标题栏 30 |
| 工具栏 `toolbar` | 48 / 40 | Carbon toolbar 48 |
| 页签带 `tabstrip` | 40 / 36 | Ant line tabs 40；VS Code 编辑页签 35 ≈ 36 |
| 侧栏 `side` | 320 / 300 / 256 / 240 / 232 / 208 / 200 / 192 / 168 / 64 / 48 | Jira 320、VS Code 资源管理器 300、Carbon 256、MUI Drawer 240、驾驶舱 232、Ant Pro 208；200/168 为驾驶舱平板收窄档，64/48 为平板上侧栏收成图标栏 |
| 图标条 `rail` | 48 | VS Code Activity Bar 48 |
| 侧面板 `panel` | 320 / 300 / 280 / 240 / 208 / 192 | 同侧栏；`vs-code` 用 300；280 为平板收窄档 |
| 停靠面板 `dock` | 240 / 192 | 编辑器下方面板高度，192 为平板降低档 |
| 状态栏 `bottom` | 28 / 24 / 22 | VS Code 状态栏 22；驾驶舱 24 |
| 底栏 `footer` | 56 / 32 / 28 / 24 | 普通底带 28/24、信息栏 32；Material 底栏导航 56 |

守两条：**同一套外壳的同一档里，一个名字只有一张脸**；**每个数都在这张表里**。写了表外的数，或同一壳内同名两个值，`partition.test.ts` 就失败。

## 断点

窄屏把「这套布局真正摆出来的区」里声明了抽屉的那些摘掉，剩下的层按原顺序排成一列，区里的槽位改走承载位。桌面没出现的容器是这套布局没用它，不参与抽屉判定。

## 求值与画面的一致性

一套布局在同一端只算一次，预览与运行时吃同一份结果（`evaluateSlots` / `diagnosis.probeRun` 调同一个求值器，`assertNoDrift` 守漂移）。四条口径决定了「算出来的格子」和「画出来的块」不会各说各话：

- **朝向只认声明**。区的朝向是区的事实，不按这一格的宽高比反推：横条里的一枚 24×56 图标仍是横排一格。槽位只有单一方向形态时（顶栏动作带天生是横的），把它放进竖条区不是「尺寸差一点」而是这个方向铺不出来，求值当场点名，不返回「最接近的形态」。
- **形态的最小宽高是它至少要占的几何**。单图标形态（铃铛、齿轮、头像、搜索图标、切换器图标、导航/页签入口）的 `minWidth` 必须等于 `minHeight`：方形点按目标不可能比它自己更窄，写 0 会让求值以为能在 0 宽里就地展开。
- **格子尺寸由求值说，不由 CSS 按内容猜**。`SlotEvaluation.share` 给出宽高，绑定层写成行内 `--kw-pt-slot-width` / `--kw-pt-slot-height`，CSS 只拿它当上限（`max-inline-size` / `max-block-size`），因为区内边距与间距是令牌给的、各外观档不同。
- **同段共享带宽按需求分**。带内的槽位按区归并（段只是带内分段），每个槽位报「首选形态要占多少」与「最小下限」，需求总和放不下时按权重比例摊、剩余给主内容区；扣噪（槽位间 `4`、段间 `8`、竖条首尾段 `21`）全部在 `shell-layout` 契约里声明，与 `appearance/shell.css` 的 gap / padding 同源。

画什么由形态决定，不按宽度再猜一遍：`page-head-compact` 就是一行标题（不再带卡片外框与动作行），图标形态只出图标，承载位形态（抽屉/浮层）不就地铺内容。雪碧图按最终标记里真实引用到的 `#icon-*` 收口，未收录的名字当场报错，不静默出空白图标。

## 与 console / topnav 的关系

六族全部由本包渲染。`console` 与 `topnav` 两个实现包留在 `shells/implementations/` 作**保留位**（`shells/registry.ts` 审计为 `reserved`，被选中即抛错，不静默降级）。应用选的是外壳 + 布局，换实现不影响业务页面。

## 登记

- `shells/forms/<族>/form.json`：容器位池 + 槽位落区（`kaiwu.shell-slots/4`）
- `shells/forms/<族>/layouts/<名字>.json`：这套布局用哪几个容器、怎么排、多宽
- `shells/forms/<族>/manifest.json`：`preview.renderer = partition`
- `appearance/capabilities.json`：本包承载的默认族（`region-5`）
