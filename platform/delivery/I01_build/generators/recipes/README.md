# recipes 生成器

把黄金路径配方正本 `governance/J05_assets/recipes/recipes.json`（schema `kaiwu.recipes/1`）投影成给人看的配方说明：

- `governance/J05_assets/recipes/README.md`：配方总表（必选/可选系统、版本范围、默认装配、适用场景、示例）与每条配方详情，含 `新建项目.mjs --recipe <id>` 用法。

用法：

```
node platform/delivery/I01_build/generators/recipes/build.mjs           # 重建
node platform/delivery/I01_build/generators/recipes/build.mjs --check   # 只比对，不一致退出 1
```

生成物是投影、不手改；要改配方内容改 `recipes.json`，再跑生成器与门禁 `检查配方.mjs`（ADR-0048 / R-ARCH-13）。
