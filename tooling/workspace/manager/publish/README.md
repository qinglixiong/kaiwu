# kaiwu-cli

Kaiwu 工作区与独立项目管理 CLI 的独立分发包。命令、`--json` 结果对象（`kaiwu.cli-result/1`）、`--dry-run` 与退出码与平台仓库内开发入口完全一致。

```bash
npm install -g kaiwu-cli      # 安装后命令名为 kaiwu
kaiwu workspace init ./MyWorkspace --name "My Workspace"
kaiwu project create my-app --title "My App" --template node-service --json
kaiwu workspace status --json
kaiwu app --workspace ./MyWorkspace --port 4319   # 启动本地统一应用（五区 Shell · Studio · 业务模块）
```

- 模板、前端资产、产品 Profile、能力资产目录与项目契约随包分发（`resources/`），不依赖 Kaiwu 平台仓库 checkout、cwd 或环境变量。
- `kaiwu app` 只监听本机回环地址，默认 `127.0.0.1:4319`；数据读写目标本地工作区（`--workspace`、`KAIWU_APP_WORKSPACE` 或当前目录向上查找）。
- 退出码：`0` 成功 / `1` 失败 / `2` 参数错误 / `3` 冲突。
- 许可证与分发义务见同包 `LICENSE` 与 `NOTICE`（Apache-2.0）。
- 本包由平台仓库构建产生，源码与唯一事实源在仓库中；包内不复制业务规则。
