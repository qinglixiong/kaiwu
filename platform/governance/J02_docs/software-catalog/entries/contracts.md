<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# contracts · 契约与协议

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/contracts` |
| Domain | core |
| Owner | `group:platform/contracts` |
| Lifecycle | production |
| 一句话职责 | 资源契约、模块契约、系统契约、端口声明与错误码词表 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `contracts/resource` | 资源契约协议 | `contracts/B07_contract/contracts` |
| `contracts/ports` | 端口声明 | `contracts/D08_port/contracts` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[client-runtime](./client-runtime.md)、[client-runtime](./client-runtime.md)、[resource-engine](./resource-engine.md)、[resource-engine](./resource-engine.md)、[integration](./integration.md)、[integration](./integration.md)、[host](./host.md)、[host](./host.md)、[delivery](./delivery.md)、[delivery](./delivery.md)

## 归位层（2 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| B07 | B07 协议与契约层 | library | production | `contracts/B07_contract` |
| D08 | D08 端口层 | library | production | `contracts/D08_port` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
