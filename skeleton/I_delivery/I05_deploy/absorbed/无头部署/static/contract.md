# static 部署契约

状态：冻结
一句话：纯静态部署——只构建前端，数据留在用户浏览器。

## 行为条款
- `build/` 用 Vite 构建静态产物；无服务端进程、无 API、无认证。
- 数据适配器用 local（IndexedDB）；无需任何服务端凭据。

## 限制
- 只承载纯客户端项目；一切后端能力不可用。

## 不支持
- 不支持 API 路由、认证、服务端数据、邮件。

## 实现
- `foundation/deploys/static/build/{index,vite.config}.ts`。
