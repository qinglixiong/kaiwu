# cockpit-theme — 驾驶舱主题（唯一一套）

在 `[data-theme='cockpit']` 与 `[data-theme='cockpit-dark']` 下覆写 `--kw-s-*` 语义角色：表面、文字、品牌绿（实测 `#316e50` 系）、状态色、焦点环。

**只翻颜色与材质**。圆角、控件高度、图标尺寸、间距属于几何，由 `cockpit-tokens` 决定，主题不得覆盖。

用法：`<html data-theme="cockpit">` 或 `data-theme="cockpit-dark"`。切换时只换属性值。
