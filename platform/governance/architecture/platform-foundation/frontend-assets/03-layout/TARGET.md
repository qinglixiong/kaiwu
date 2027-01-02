# 目标完成态

> 本文件只写目标效果与可观察完成态；现状差距与代码定位归 [IMPLEMENTATION.md](IMPLEMENTATION.md)，边界论证归 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 目标效果

1. 一套外壳挂多套布局算法；每套算法声明栅格轨道、主内容区、槽位落区与降级顶替，几何只由求值器算一次，装配、预览、诊断、CLI 读同一份结论。
2. 轨道策略是封闭词汇：`fixed / flex / auto / bounded / capped`，同一份声明同时给出浏览器 CSS 轨宽与平台像素解，不出现「CSS 说 232、溢出判断说 240」这类打架。
3. 断点阶梯由轨道最小宽派生：固定列加 flex 下限加间距就是该档最小宽，从宽到窄找第一个装得下的档；阈值、参考视口、宽档像素只有一处事实源。
4. 两个密度概念互不冒充：外观密度 `comfortable / standard / compact` 依附布局档；区域形态密度 `regular / compact / icon` 由区实际分到的宽度派生。
5. 结构尺寸（抽屉宽、条目高、行高、分隔线）归几何与外壳令牌；profile 只覆写外观，不夹带结构。

## 可观察完成态

- 改一套算法的轨道像素，CSS 轨宽、像素解、断点最小宽三处同时跟着变，无第二份手写阈值或列宽规则。
- 全仓 CSS 不出现第二套 `grid-template-columns / areas` 计算；区位置完全由求值内联的栅格决定。
- 新增一档布局：轨道校验、形态可行、主内容区、几何一致性由 `check-shell-assets` 逐断点诊断，error / warn 可阻断。
- 结构尺寸从 profile CSS 移出后，换 profile 只改外观令牌，不改盒子宽高与条目行高。
- 本层 [ACCEPTANCE.md](ACCEPTANCE.md) 每条都可执行并有可观察结果，机检项已接进 `check-*`。
