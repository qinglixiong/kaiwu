# cockpit 样例数据目录

本项目选择将只读演示种子放在 `data/seed.json`，供 `backend/seed.ts` 构建本地演示数据；运行时持久化写入 `.data/cockpit.json` 或 `COCKPIT_DATA_FILE` 指定位置。种子与运行态分离，运行时不得覆盖种子。

目录中的项目台账、收支流水、设计资产、帮助正文和演示角色仅为样例数据，不是真实用户或生产数据。该 `data/` 结构是 cockpit 自己的选择，不是 Kaiwu 对所有产品的强制目录。
