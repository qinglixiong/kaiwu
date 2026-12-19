# C05 入口与装配层

- 目录：`C_application/C05_composition_root/`
- 六边形环位：装配根（最外层特例）
- 放什么：程序入口、启动、依赖接线（composition root）、生命周期（初始化/就绪/优雅退出）
- 不放什么：不写业务规则、不放领域逻辑、不做业务计算。
- 允许依赖：**允许认识所有层**（唯一白名单）；具体实现选择集中在这里。
- 完成检查：只接线不写规则；端口↔实现绑定集中在此；启动与优雅退出可验证。
- 行业参考：Composition Root、DI 容器、Bootstrap
- 详则：`J_governance/J02_docs/分层标准.md`
