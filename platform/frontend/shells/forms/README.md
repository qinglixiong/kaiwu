# 布局形态（`shells/forms/`）

一种形态一个资产目录，目录名就是资产 id（如 `header-tabs-sidebar-content-footer`）。资产中心「布局」维度列的就是这 13 个目录，不多不少。

## 一个形态目录里有什么

| 文件 | 说什么 |
| --- | --- |
| `form.json` | `kaiwu.shell-slots/2` 声明：区域集合、每个槽位落在哪个区、`kaiwu.layout-tracks/1` 的列/行轨道。这是形态的唯一事实源。 |
| `manifest.json` | 能力声明。`preview.renderer` 说这个形态由哪个实现画（`partition` / `console`），归属只写这一处。 |
| `.capability.json` / `version.json` | 能力描述与版本。 |

## 不写什么

- **不写视图清单**：一个形态只有一种样子，宿主派生唯一视图（`view=default`），不在资产里另编一份样例清单。
- **不写 `implementation` 字段**：归属只在 `manifest.json.preview.renderer` 写一次。
- **不写静态示例页**：预览由通用预览宿主 `/assets/preview/<form>?view=default&theme=&end=` 现场渲染。

## 加一种形态

1. 按上面的表加一个目录；
2. 在 `shells/registry.ts` 里它会被自动认领，若选了一个未实现的渲染器会在审计时报错；
3. 跑 `npm run test:one -- platform/frontend/shells/tests/registry.test.ts platform/tools/tests/showcase.test.ts`。
