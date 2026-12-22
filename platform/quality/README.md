<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# quality · 质量与测试

> 测试与验收、门禁脚本与工具、测试夹具与数据

| 栏 | 内容 |
|---|---|
| System | `quality` |
| Domain | delivery-runtime |
| Owner | `group:platform/quality` |
| Lifecycle | production |
| 组件数 | 3 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `quality`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `quality/gate` | 统一门禁入口 | `quality/J06_scripts/脚本/检查全部.mjs` |

## 消费契约（consumesApis）

- `api:governance/rules`

## 依赖系统（dependsOn）

- `system:kaiwu/governance`（[governance](../governance/README.md)）

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位组件（3 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| I03 | I03 测试与验收层 | library | production | `quality/I03_test` | [README](./I03_test/README.md) |
| J06 | J06 脚本与工具层 | tooling | production | `quality/J06_scripts` | [README](./J06_scripts/README.md) |
| J07 | J07 测试夹具与数据层 | tooling | production | `quality/J07_fixtures` | [README](./J07_fixtures/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/quality.md)
