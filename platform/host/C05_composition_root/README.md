# C05 入口与装配层

- 目录：`host/C05_composition_root/`
- 六边形环位：装配根（最外层特例）
- 放什么：程序入口、启动、依赖接线（composition root）、生命周期（初始化/就绪/优雅退出）
- 不放什么：不写业务规则、不放领域逻辑、不做业务计算。
- 允许依赖：**允许认识所有层**（唯一白名单）；具体实现选择集中在这里。
- 完成检查：只接线不写规则；端口↔实现绑定集中在此；启动与优雅退出可验证。
- 行业参考：Composition Root、DI 容器、Bootstrap
- 详则：`governance/J02_docs/分层标准.md`

## 装配期校验与拓扑 CORS

- 装配根选件后经 `validateAssembly`（`compatibility.mjs`）fail-fast：实例 `requires ⊆ 载体 provides`；不咬合报 `ADAPTER_INCOMPATIBLE`；能力未核实报 `ADAPTER_UNKNOWN`（unknown 不猜、不放行）；跨端口组合规则违反报 `COMBO_VIOLATION`，点名规则号。
- 拓扑 CORS 策略（`topology-cors.mjs`）：integrated 同进程同端口同源，不发跨域头，深链回退入口 `/`；separated 只装 API，按 Origin 白名单放行、允许凭证、回答 OPTIONS 预检，白名单外 Origin 拒绝。
- 口径对齐 `contracts/D08_port/contracts/deployment.md`（5 拓扑 / 6 载体 / COMBO-01~05）。
