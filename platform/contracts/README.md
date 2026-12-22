<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# contracts · 契约与协议

> 资源契约、模块契约、系统契约、端口声明与错误码词表

| 栏 | 内容 |
|---|---|
| System | `contracts` |
| Domain | core |
| Owner | `group:platform/contracts` |
| Lifecycle | production |
| 组件数 | 2 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `contracts`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：`import * as api from '#platform/contracts'`，入口 `contracts/index.mjs`；也可按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `contracts/resource` | 资源契约协议 | `contracts/B07_contract/contracts` |
| `contracts/ports` | 端口声明 | `contracts/D08_port/contracts` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

不依赖其他系统。

## 被依赖（反向）

[client-runtime](../client-runtime/README.md)、[resource-engine](../resource-engine/README.md)、[integration](../integration/README.md)、[host](../host/README.md)、[delivery](../delivery/README.md)

## 归位组件（2 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| B07 | B07 协议与契约层 | library | production | `contracts/B07_contract` | [README](./B07_contract/README.md) |
| D08 | D08 端口层 | library | production | `contracts/D08_port` | [README](./D08_port/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/contracts.md)
