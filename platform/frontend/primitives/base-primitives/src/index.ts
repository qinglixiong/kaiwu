// 驾驶舱原语层：表面 / 行容器 / 按钮底座。只消费 --kw-s-* 语义令牌，不含业务样式。

export const PRIMITIVE_FILES = [
    'appearance/surface.css',
    'appearance/button.css',
    'appearance/row.css',
] as const;

export function primitiveCssFiles(): string[] {
    return [...PRIMITIVE_FILES];
}
