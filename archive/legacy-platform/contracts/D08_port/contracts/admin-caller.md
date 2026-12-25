# AdminCaller 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/admin-caller.contract.md 迁移）
一句话：远程动作调用端口——适配器把动作名与参数送到服务端，不认识任何业务模块。

## 接口面
- `ApiCaller = (action: string, body?: Record<string, unknown>) => Promise<unknown>`

## 行为条款
- 动作名是服务端唯一路由键，服务端入口见 B07 server 契约（ServerApiFactory）。
- 适配器只做传输，不做业务分发、不 import 业务模块。

## 限制
- body 须可 JSON 序列化。

## 不支持
- 不提供流式响应、上传分片、多路复用。

## 实现
- 迁移源：foundation/kernel/ports/admin-caller.ts；浏览器侧由 remote 数据通道/应用壳提供；云函数与 full-server 共用同一动作分发语义。
- 新实现落点：client-runtime/A06_data_access（端侧调用）+ integration/F02_rpc（传输，机动层）；Wave 1 落端侧形状。