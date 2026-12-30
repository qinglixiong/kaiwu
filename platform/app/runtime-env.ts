/**
 * 服务端渲染的 React 构建口径：与客户端 bundle 保持一致（`build-app-client.ts` 已 define NODE_ENV=production）。
 *
 * 同一份 UI 不该在两端跑不同构建：浏览器拿生产构建，服务端却跑开发构建，等于每次请求都付一遍
 * 开发态的类型校验与告警分支。本模块只设默认值，不覆盖调用方显式声明的 NODE_ENV——
 * 需要开发态告警时 `NODE_ENV=development node kaiwu.ts app` 即可。
 *
 * 必须作为 server.ts 的第一条 import：ESM 按 import 顺序求值，react / react-dom 在之后才解析。
 */
if (process.env.NODE_ENV === undefined) process.env.NODE_ENV = 'production';
