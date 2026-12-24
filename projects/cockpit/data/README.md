# 运行态数据分区（data/）

`data/` 是项目运行态数据分区（准入定义 D9），与消费侧资产分区互不混放：存放只读种子 `seed.json`、本机持久化快照与导出包。`seed.json` 与 `backend/seed.ts` 的 `seedDatabase()` 同构，内化项目台账、收支流水、设计资产目录、帮助正文与演示角色；现有运行态仍落在 `.data/cockpit.json`（或 `COCKPIT_DATA_FILE` 指定路径），启动与测试行为不变。

本机态文件按 `data/*.local*` 在 `.gitignore` 中忽略，不进版本库；根目录 `projects/*/data/` 默认忽略，本项目以 `!data/seed.json` 例外随仓入库（源数据即 `seed.json`，`backend/seed.ts` 直接读取）。种子调整只改 `seed.json`，运行写入不覆盖种子。
