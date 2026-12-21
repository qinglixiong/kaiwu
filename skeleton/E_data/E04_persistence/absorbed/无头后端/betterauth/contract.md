# betterauth 认证适配器契约

状态：核心门面 + 两个能力组冻结（跟随 auth 端口能力组模型）
一句话：账户面适配器（Better Auth = 2026 自托管默认，MIT、存你自己库）；实现 AuthFacade 核心门面 + 全部能力组。

## 行为条款
- 认证表（user/session/account/verification）落 libsql：线上 Turso 同库、本地回退 SQLite 文件。
- 实现核心 `AuthFacade` 与 `Required<AuthCapabilities>`（selfService + accountControl 两组全给）；业务只认端口，换认证库 = 换这个适配器。
- `PasswordResetHandler` 只收一次性 token 事件，链接拼装归应用层（见 auth 契约）。
- 请求来源经 `deriveRequestOrigin` 统一推导。

## 限制
- 依赖 `better-auth` + `drizzle-orm/libsql` + `@libsql/client`；仅服务端运行。
- 会话 7 天、重置 token 30 分钟、登录失败限流 5 次 / 15 分钟（口径见 auth 端口契约）。

## 不支持
- 不做 OAuth / 短信验证码登录（端口未声明）。

## 实现
- `foundation/backends/betterauth/{auth,memory}.ts`；`memory.ts` 为内存实现（测试用）。
