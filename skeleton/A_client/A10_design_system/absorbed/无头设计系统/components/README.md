# components/ — 组件图纸库：按「组件/方案」分组

每个组件一个目录，目录下每份**长相方案**一个子目录：`contract.json`（**数据唯一源**，含 spec 数据 + 血统）+ `spec.ts`（由 `foundation/tools/build-specs.mjs` 生成的类型镜像，勿手改）。图纸只声明"长什么样"（--hs-* tokens 与部件/状态/尺寸），**不含行为**（行为归引擎：复杂件 Ark/Zag 状态机，原生语义件用原生元素）、**不含业务**（业务归 projects）、**不含实现**（实现归 frontends/<框架>/ui）。

```
components/
  button/classic/     经典按钮：小圆角、发丝边、语义色填充
  button/pill/        药丸按钮：全圆角、无边框、软底
  switch/classic/     经典开关：药丸轨道、圆滑块（Ark 引擎首件）
  primitives/base/    行/按钮/面板的 DOM 契约（hs-row / hs-btn / hs-panel + is-*）
  shell/console/      真版五区外壳契约（右栏浮层/抽屉/五档断点）
```

## 命名铁律

- **方案名是长相的身份**（classic/pill/qoder…），**禁止 v1/v2 序号**——版本暗示"取代"，与并存矛盾。
- 契约格式的版本只写进 `contract.json` 的 `version` 字段，不参与选择、不进目录名。
- 一个组件最多 3 份长相；第 4 份出现先拆组件或改用 tokens/theme。

## 切换

`shell.config.ts` 的 `design.uiSpecs`：key=组件名，value=方案名。`foundation/frontends/web/react/ui/specs.ts` 的 `selectUiSpec('button', 'classic')` 按名取图纸。

## 从旧项目拿新长相（增加而非替换）

项目A 的按钮观感好 → `button/` 下加一个身份目录（如 `button/project-a/`），写 `spec.ts` 映射 --hs-* → config 切过去。`classic/`、`pill/` 原封不动。
骨架不同的不是长相，是新组件——先过准入：能不能由现有基层拼成配方？

## 血统登记（搬入第 0 步，先于抽契约）

外部来源的组件/长相，contract.json 必须带 `provenance` 字段；自研件记 `mode: "original"`：

```json
"provenance": {
  "mode": "code-import | reference-only | original",
  "repo": "https://github.com/<owner>/<repo>",
  "commit": "<sha>",
  "license": "MIT",
  "licenseUrl": "<许可证原文地址>",
  "retrievedAt": "YYYY-MM-DD",
  "note": "补充说明"
}
```

- **code-import**：来源与许可可核验，且许可过 `release` 检查的白名单，才允许搬代码。
- **reference-only（血统不明）**：来源写"用户提供"等无法核验的，默认按版权保留处理——只参考长相/交互/部件划分，抽成我们自己的契约后用我们的令牌与引擎从零重写；**一行代码/CSS 都不搬**，也不进资产库。日后补上许可证明可升级为 code-import。
- 人工成本边界：机器管结构/令牌/无障碍/命名/许可（门禁），人只登记来源 + 浏览器验收。