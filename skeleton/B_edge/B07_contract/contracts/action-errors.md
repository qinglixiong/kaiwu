# Action Error 契约（B07 协议与契约 · 宿主 action 错误模型）

状态：冻结（2026-12-22 追加；不改动既有 server.md / remote-wire.md / resource.md 的任何条款）
一句话：C05 宿主页面表单动作与 `/api/<项目>/<动作>` 共用同一套错误码、HTTP 状态映射与错误响应体；前端与测试只认稳定字符串 `code`，不认数字状态或自由文案。

## 接口面
- `ACTION_ERROR_CODES`（封闭词表，码 → HTTP 状态）：
  - `VALIDATION_FAILED` 400（字段校验失败）· `INVALID_ARGUMENT` 400（请求参数不合法）· `UNAUTHORIZED` 401（未登录/会话失效）
  - `FORBIDDEN` 403（权限不足）· `PASSWORD_CHANGE_REQUIRED` 403（必须先改密）· `NOT_FOUND` 404（资源/动作不存在）
  - `CONFLICT` 409（状态冲突）· `PAYLOAD_TOO_LARGE` 413（请求体过大）· `RULE_VIOLATION` 422（业务守卫不通过）
  - `INTERNAL_ERROR` 500（未知异常统一兜底）
- 错误响应体（冻结）：`{ ok: false, error: { code: string, message: string, fields?: Record<string,string>, requestId?: string } }`
- 模块导出：`ACTION_ERROR_CODES`、`ACTION_ERROR_SCHEMA = 'action-error/1'`、`isActionErrorCode`、`httpStatusForActionCode`、`actionCodeForHttpStatus`、`actionErrorBody`、`isActionErrorBody`。

## 行为条款
- 所有失败响应必须带 `error.code` 且必须是词表内字符串码；禁止用数字 HTTP 状态充当 `code`。
- `fields` 只放字段级文案（字段名 → 原因），只对 4xx 有意义。
- `message` 面向人：4xx 可展示业务原因；5xx 一律 `服务器内部错误`，真实异常只进服务端日志（带 requestId），不返回给客户端。
- `requestId`：宿主为每个请求解析/生成（复用 H01 `resolveRequestId`），同时写入响应头 `x-request-id` 与错误体 `error.requestId`；合法传入的 `x-request-id` 原样透传。
- 失败动作必须进入审计：`result` 取 `fail`（业务/系统失败）或 `denied`（权限/CSRF 拒绝），并带 `code`、`requestId`、`role`、`project`。
- 项目 action 抛错统一用 C05 `ActionError`（`ActionError(code, message, { fields })`）；未知异常由宿主映射为 `INTERNAL_ERROR`。
- 表单动作失败时仍以 303 重定向回来源页并带 `error` 闪信（页面体验契约不变）；JSON 调用返回本契约错误体。

## 限制
- 不替代 RFC 9457 `application/problem+json`（F02 服务间 RPC 用 F02 自己的 problem 序列化）；宿主 action 是面向页面/同源 FETCH 的简化信封。
- 不提供嵌套错误数组；字段级错误统一放 `fields`。

## 不支持
- 不支持多错误码并列；一次失败只返回一个主 `code`（字段级细节走 `fields`）。
- 不支持把堆栈、SQL、文件路径放进 `message`。

## 实现
- 契约常量与校验：`skeleton/B_edge/B07_contract/src/action-error-contract.mjs`（经 `#b07` 正门导出）。
- 宿主接线：`skeleton/C_application/C05_composition_root/src/app/action-errors.mjs`（`ActionError` / `toActionError` / `toActionErrorBody`）+ `src/app/server.mjs`（分发、响应、审计）。
- 契约测试：`skeleton/B_edge/B07_contract/tests/action-error-contract.test.mjs`；宿主行为测试：`skeleton/C_application/C05_composition_root/tests/host-hardening.test.mjs`。