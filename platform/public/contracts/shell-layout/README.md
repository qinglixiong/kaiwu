# shell-layout

外壳下面的布局算法（`kaiwu.shell-layout/2`）。

## 为什么单独一层

外壳只回答「页面有几个常驻容器」。容器怎么摆、每个轨道给多少空间、**哪个容器是主内容区**、
**每个容器收哪些槽位**，是另一个维度：同一个外壳下可以有不同的摆法、不同的宽度，也可以并列多套。

| 想做的事 | 改哪里 |
| --- | --- |
| 侧栏从 232 改到 200 | 这套算法 `columns[0].px` 一个数字 |
| 顶栏通宽 / 被侧栏切断 | 两套算法，同一个外壳 |
| 主内容区换成另一块 | 这套算法的 `mainContainer`，以及 `main` 落在哪个容器的 `containers` |
| 某个槽位从顶栏挪到侧栏 | 把这条从 `containers.header` 移到 `containers.side`，数组位置就是区内顺序 |
| 这一档没有品牌位 | 写进 `degraded`，说清由谁顶替 |
| 侧栏展开的过渡时长 | 主题 token；算法只引用 token 名 |

## 一套算法声明什么

| 字段 | 说什么 |
| --- | --- |
| `grid` / 轨道 | 这套布局真正出现哪几个容器、怎么排、每列每行给多少（`kaiwu.layout-tracks/1`） |
| `mainContainer` | 主内容区是哪个容器。必填，必须在这套 `grid.areas` 里 |
| `containers` | 每个容器按顺序收哪些槽位：`{ slot, section?, anchor?, presentation? }[]`。数组下标就是区内顺序 |
| `degraded` | 这一档谁顶替谁：`{ <槽位>: { target, mode } }`。只能写这一档确实没落位的槽位 |
| `source` | 这套数从哪来（`spec` / `measured` / `chosen`） |
| `motion` | 哪个部件要动、动哪一类、引用哪个 token；时长与曲线在主题里 |

`section` 只能取 `leading` / `body` / `trailing`，`anchor` 缺省等于槽位 id。**断点不改落区**：
没有 `desktop` / `tablet` / `mobile` 覆盖，窄档就是把容器收进 `surfaces`，或者另开一档。

## 动效归属

`motion` 由算法声明：哪个部件要动、动哪一类、引用哪个 token。
时长与曲线的实际值在主题里定义。改动画去主题改 token，改布局改算法的引用，互不牵动。
