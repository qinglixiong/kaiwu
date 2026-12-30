export declare const TOKEN_PREFIX: '--kw';
export declare const TOKEN_LAYERS: readonly ['primitives', 'semantic', 'components'];
export type TokenLayer = 'primitives' | 'semantic' | 'components';
export declare const COCKPIT_TOKEN_FILES: readonly [
  'appearance/tokens.css',
  'appearance/base.css',
  'appearance/texture.css',
  'appearance/shell-geometry.generated.css',
];
export declare function tokenCssFiles(): string[];
export declare function isTokenVariable(name: string): boolean;
