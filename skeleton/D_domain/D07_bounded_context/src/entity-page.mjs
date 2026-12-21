/**
 * 配置驱动的实体页声明（纯类型，零框架、零 JSX、零 IO）。
 *
 * 一页「列 + 搜索 + 表单 + 行/页动作 + 权限」全部由这一份声明描述：
 *   - list：复用 view-spec 的 ListSpec（列、搜索、卡片、详情、facets、views、quickCreate）
 *   - forms：新建 / 编辑弹层的 FormSpec（字段、默认值、占位）
 *   - actions：页级创建 + 行级动作（ActionSpec 的 denyReason 仍是「只降不藏」）
 * 页面只剩接线：把 onCreate / onSubmit / onRowAction 调到服务层。
 */
/** 实体页的行内操作 id 约定：内置动作与自定义动作分开命名空间 */
export const ENTITY_ACTION = {
    edit: '__edit__',
    remove: '__remove__',
};
