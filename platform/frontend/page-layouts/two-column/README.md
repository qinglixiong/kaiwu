# 双栏（two-column）

页面分区资产：只提供一份 `PageLayoutDeclaration` 声明数据，形状与校验归 `public/contracts/page-layout`。

- 区：primary / secondary
- 插入点：primary-content / secondary-content
- 承载要求：second-column / independent-scrolling
- 渲染不在这里：装配器按声明投影，外壳按投影布线。

两个等宽区并排，各自滚动；适合一边是表单、一边是实时预览这类并列工作。
