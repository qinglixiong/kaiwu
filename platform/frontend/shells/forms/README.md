# 布局形态（`shells/forms/`）

一族外壳一个资产目录，目录名就是资产 id：`region-1` … `region-6`，**数字是这个族每套布局实际出现的容器数**（1 区就是单容器，5 区就是侧栏+顶栏+页签+内容+状态栏这 5 个）。

`form.json` 的 `regions` 是**候选位池**，通常多于这个数：5 区的池子里有 9 个候选位（多加停靠面板、侧面板、图标条、底栏），因为它要同时支撑 vs-code 那套排法；具体哪几个出现、各在哪、多宽，由 `layouts/` 下每套档说了算。所以「几区」看布局，不看池子。

资产中心「外壳」维度列的就是这 6 个目录。

## 一个形态目录里有什么

| 文件 | 说什么 |
| --- | --- |
| `form.json` | `kaiwu.shell-slots/4` 声明：容器位池（`regions`）、每个槽位落在哪个区。尺寸不写在这里。 |
| `layouts/<名字>.json` | `kaiwu.shell-layout/1`：这套布局真正出现哪几个容器、`grid.areas` 怎么排、`kaiwu.layout-tracks/1` 的列/行轨道，以及 `source` 出处。尺寸只在这里。 |
| `manifest.json` | 能力声明。`preview.renderer` 说这一族由哪个实现画（六族都是 `partition`），归属只写这一处。 |

## 尺寸的出处（`source`）

每套档必填 `source`，写明这套数从哪来。三档之分就是「真对标」和「照着像」的分界：

| `kind` | 意思 | 要求 |
| --- | --- | --- |
| `spec` | 设计系统或产品文档写明的值（如 Pro `siderWidth = 208`、Carbon side nav 256、VS Code Activity Bar 48） | `url` 必填，指向那一条规范 |
| `measured` | 产品里量出来的值，官方没有单列（如 Atlassian top nav 56、GitHub header 64、Jira 页签带 40） | `url` 必填，指向产品/量测依据 |
| `chosen` | 官方本来没有这个数，平台按密度定的（如驾驶舱 232、VS Code 面板高 240、GitHub footer 24） | `basis` 要写清定的是哪几个数 |

`basis` 写具体条目名或字段名，不写「对标某产品」这种形容词。测试里有一条守着它：没有出处、或自称 spec/measured 却给不出地址的档，直接红。

## 区的行为字段

`regions[]` 除了 `id/label`，还说清这个区在页面里怎么活。缺省值都写在契约里，声明只写与缺省不同的：

| 字段 | 取值 | 意思 |
| --- | --- | --- |
| `scroll` | `page`（缺省） / `region` | 谁滚：`region` 是区自己滚（主内容区、侧栏面板，面板内容再多也不把整页顶走）；`page` 随整页滚。 |
| `sticky` | 布尔 | 整页滚时钉在边上（顶栏、页签带）。 |
| `safeArea` | 布尔 | 贴安全区（手机刘海、底部指示条），顶边与底边的区才需要。 |
| `collapse` | `{ at, density }` | 到 `at` 这一档及更窄时换成更紧的密度档：`icon` 48px、`compact` 200px（`SHELL_REGION_DENSITY_WIDTH_PX`）。列宽随之换，槽位内容按新密度退化。 |

密度档是给槽位内容看的信号，不是样式开关：`icon` 档的区只放图标入口，导航在那里就是图标条；放不下完整导航树是区宽决定的，不是导航槽位改了自己的身份。

## 不写什么

- **不写视图清单**：一个形态只有一种样子，宿主派生唯一视图（`view=default`），不在资产里另编一份样例清单。
- **不写 `implementation` 字段**：归属只在 `manifest.json.preview.renderer` 写一次。
- **不写静态示例页**：预览由通用预览宿主 `/assets/preview/<form>?view=default&theme=&end=` 现场渲染。

## 加一族外壳或一套布局

加布局：只在现有族的 `layouts/` 里加一个文件，并在 `form.json` 的 `layouts` 里登记；外壳与渲染代码不动。

加族：按上面的表加一个目录；

2. 在 `shells/registry.ts` 里它会被自动认领，若选了一个未实现的渲染器会在审计时报错；
3. 跑 `npm run test:one -- platform/frontend/shells/tests/registry.test.ts platform/tools/tests/showcase.test.ts`。
