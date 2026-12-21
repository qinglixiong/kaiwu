# desktop/electron（骨架）

desktop 形态的 Electron 绑定占位。本轮只证明多端结构可插拔：

- `entry/main.tsx`：入口存在性
- `foundation/frontends/desktop/dev.config.ts`：Electron 开发态契约（未实现）
- 业务与领域声明来自 `foundation/kernel/`、`projects/cockpit/`，与 web 共享

切换到本形态需先在 `shell.config.ts` 配 `frontend: 'desktop/electron'`，并实现 dev 与构建后才可运行。
