export declare const COCKPIT_THEME_MODES: readonly ['cockpit', 'cockpit-dark'];
export type CockpitThemeMode = 'cockpit' | 'cockpit-dark';
export declare const THEME_ATTRIBUTE: 'data-theme';
export declare function themeAttributeFor(mode: CockpitThemeMode): string;
export declare function isCockpitThemeMode(value: string): value is CockpitThemeMode;
