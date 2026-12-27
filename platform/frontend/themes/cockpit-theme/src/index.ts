// 驾驶舱主题：只翻 semantic 层的颜色与材质；几何、控件档、图标档由令牌层决定，主题不得覆盖。

export const COCKPIT_THEME_MODES = ['cockpit', 'cockpit-dark'] as const;
export type CockpitThemeMode = (typeof COCKPIT_THEME_MODES)[number];

export const THEME_ATTRIBUTE = 'data-theme';

export function themeAttributeFor(mode: CockpitThemeMode): string {
    return mode;
}

export function isCockpitThemeMode(value: string): value is CockpitThemeMode {
    return (COCKPIT_THEME_MODES as readonly string[]).includes(value);
}
