# page-templates/ — 页面模板（地基，不是业务页面）

- `ListPage` = PageShell + ManagedTable + 搜索/分页/摘要/详情；页面只声明 ListDefinition。
- `FormPage` = PageShell + Field/Input + 底部动作；页面只给字段与动作。
- 模板只组合配方/基层件，不持业务、不新增裸样式；业务页面从 `projects/<项目>/modules/<面>/<模块>/pages/` 使用它们。

新增模板 = 在这里加一件；资产护照放 `foundation/kernel/design/passports/`，资产库自动出现。