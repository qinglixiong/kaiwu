# Runtime 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/runtime.contract.md 迁移）
一句话：远端服务在本地的替身形状；装配根按部署形态装真服务或装代理。

## 接口面
- `RemoteService = Record<string, (...args: unknown[]) => Promise<unknown>>`

## 行为条款
- 纯类型端口：不含部署开关、不含装配上下文、不含具体业务领域类型。
- "真服务"与"代理"必须满足同一业务接口，调用方无感知。

## 限制
- 方法一律异步、返回 Promise；参数与返回值可 JSON 序列化。

## 不支持
- 不提供流式、二进制传输、取消（AbortSignal）语义。

## 实现
- 迁移源：foundation/kernel/ports/runtime.ts（形状唯一定义，已验证）。
- 新实现落点：F_infrastructure/F02_rpc（Wave 1，机动层）；装配发生在 C_application/C05_composition_root。