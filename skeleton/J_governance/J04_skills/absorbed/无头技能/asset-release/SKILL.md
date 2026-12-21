---
name: asset-release
description: 用户说“抽出来/做成资产/作为模板/复用到其他项目”，或要新增组件、令牌、主题、后端实现、布局时使用；负责边界、血统许可、契约、绑定、独立验证与登记。
---

# 资产发布

## 先定边界

1. 识别资产类型、消费者和独立使用方式；组件 / 令牌 / 主题 / 外壳 / 后端实现 / 布局 / 模板不得混称。新增/修改令牌先读 `foundation/kernel/design/TOKENS.md`：只允许 primitives → semantic → components 三层，不新增同值别名，不把页面特例塞进全局。
2. 区分地基与项目：地基 `foundation/kernel` / `foundation/frontends` / `foundation/backends` / `foundation/deploys`，项目 `projects/<项目>/`（`project.ts` + `modules/business|manage/<模块>/module.ts` + 各分区共用的 `shared/{domain,app,ui}/`）；资产不能寄居在可替换的壳或业务里。
3. 从业务上升到骨架前，先写出第二个真实使用方；名称和参数不含业务词；写不出就留在业务。
4. 明确随资产移动的代码、样式、契约、测试、说明；不把整个仓库当默认依赖。
5. 在 `change-delivery` 中建资产任务，未经确认不改变现有产品行为。

## 清洗与独立验证

1. 清除业务数据、账号、密钥、本机路径、客户词和无意随行的模块。
2. 组件 / 后端实现登记血统与许可（来源仓库 + commit + 许可证原文）；血统不明只作参考，不搬代码。
3. 在临时目录或独立工作树安装、类型检查、测试、构建，走通一个真实使用流程。
4. 删除某个可选业务后，宿主和剩余模块仍可用。
5. 任何密钥或项目私有内容泄漏都阻断发布；许可不明先停止并请求裁决。

## 登记与切换

- 组件：`foundation/kernel/design/components/<组件>/<方案>/` + `foundation/frontends/web/react/ui/` 绑定 + `foundation/frontends/web/react/demo` 验收预览；先 `node foundation/tools/find-component.mjs recommend "用途词"`。
- 令牌 / 主题：`foundation/kernel/design/tokens/<name>/`、`foundation/kernel/design/themes/<name>/`；布局：`foundation/frontends/web/react/shell/layouts/<name>/`。
- 后端实现：`foundation/backends/<技术>/{data,auth}.ts`，业务只认 kernel 端口；驱动/SDK 只能住 backends。
- 改 `shell.config.ts` 切换；跑 `node foundation/tools/build-specs.mjs && node foundation/tools/build-docs.mjs` 与 `node verify.mjs`。
- 增加而非替换：新增目录，不覆盖旧资产；淘汰直接删除，历史由 Git 跟踪。