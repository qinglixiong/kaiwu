# Runtime 契约

状态：冻结
一句话：远端服务在本地的替身形状；组合根按部署形态装真服务或装代理。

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
- 形状由 `foundation/kernel/ports/runtime.ts` 唯一定义。
