// 驾驶舱令牌层：三层变量（primitives / semantic / components），前缀统一 --kw-。
// 铁律：字面值只允许出现在 primitives 层；主题与明暗只翻 semantic 层；组件只消费 semantic 角色。

export const TOKEN_PREFIX = '--kw';

export const TOKEN_LAYERS = ['primitives', 'semantic', 'components'] as const;
export type TokenLayer = (typeof TOKEN_LAYERS)[number];

/** 按加载顺序返回令牌 CSS 文件（相对本资产根目录）。 */
export const COCKPIT_TOKEN_FILES = [
    'appearance/tokens.css',
    'appearance/base.css',
    'appearance/texture.css',
    'appearance/shell-geometry.generated.css',
] as const;

export function tokenCssFiles(): string[] {
    return [...COCKPIT_TOKEN_FILES];
}

/** 判断一个 CSS 变量名是否属于本令牌体系。 */
export function isTokenVariable(name: string): boolean {
    return name.startsWith(TOKEN_PREFIX + '-');
}
