# 验收项

> 每条为「动作 → 可观察结果」；可机检项指向 `check-*` 或测试文件。目标归 [TARGET.md](TARGET.md)。

- [ ] 跑 `npm run check:docs` 与 `node platform/tools/check-shell-assets.ts` → 文档机检无报错，诊断覆盖 29 档 × 3 端共 87 组合，error 为 0，info 不阻断。
- [ ] 跑 `npm run test:one platform/frontend/shells/implementations/partition/tests/mobile-carrying.test.ts` → 手机档无槽位丢失，抽屉盒契约常量与 `shell.css` 尺寸一致，被迫承载数为 0。
- [ ] 跑 `npm run test:one platform/frontend/shells/implementations/partition/tests/breakpoint.test.ts` → 各档 `minWidthAt` 与轨道下限求和一致，迟滞只在恢复方向生效。
- [ ] 静态核对 `platform/frontend/components/dialog/appearance/look.css` 与 `platform/frontend/components/cascade-dropdown/appearance/look.css` 的媒体查询 → 除既有 768px、720px 缺口外，组件不得自写窄端断点阈值；新组件只引用断点令牌。
- [ ] 核对 `platform/frontend/components/table/appearance/look.css` 复选框与同类小件尺寸 → 点按目标不低于触控目标令牌下限，纯外观尺寸不冒充点按目标。
- [ ] 打开再关闭 `platform/frontend/shells/implementations/partition/src/bindings/drawer-a11y.ts` 承载的抽屉 → 开合状态 `aria-expanded` / `aria-hidden` 正确，关闭后焦点归还触发器，抽屉内焦点不逃逸。
- [ ] 核对 `platform/frontend/shells/implementations/partition/appearance/shell.css` 过渡声明 → 过渡只出现在 `prefers-reduced-motion: no-preference` 分支，减动效偏好下不产生位置或透明度过渡。
- [ ] 构造低于各档 `minWidthAt` 的合成视口跑 `platform/frontend/shells/implementations/partition/tests/synthetic-bands.ts` → 单列兜底成立；当前该极窄区间未覆盖，缺口见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。
- [ ] 核对本目录 `README.md` 第二行状态词 → 与 `platform/governance/architecture/platform-foundation/frontend-assets/layer-map.json` 加登记表 maturity 现算结果逐字一致。
