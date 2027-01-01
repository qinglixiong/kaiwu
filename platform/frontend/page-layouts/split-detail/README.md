# 主从（split-detail）

页面分区资产：只提供一份 `PageLayoutDeclaration` 声明数据，形状与校验归 `public/contracts/page-layout`。

- 区：primary / detail
- 插入点：primary-content / page-actions / contextual-detail
- 承载要求：second-column / independent-scrolling / floating-layer
- 渲染不在这里：装配器按声明投影，外壳按投影布线。

主内容与上下文化详情并排，两区各自滚动；窄屏时详情退出排布，转由外壳的浮层承载。
