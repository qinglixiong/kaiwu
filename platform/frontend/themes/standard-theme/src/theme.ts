// 主题模式求值（纯函数），竖切自 design-system/A10_design_system/themes/standard/*
export interface ThemeDescriptor {
  name: string;
  modes: string[];
  files: { palette: string; light: string[]; dark: string[] };
}
export type TokenFile = Record<string, unknown>;
export function selectModeFiles(theme: ThemeDescriptor, mode: string): string[] {
  if (!theme.modes.includes(mode)) throw new RangeError('未知主题模式：' + mode + '（允许：' + theme.modes.join(' / ') + '）');
  const modeFiles = (mode === 'light' ? theme.files.light : theme.files.dark).map((f) => mode + '/' + f);
  return [theme.files.palette, ...modeFiles];
}
/** 按 theme.json 声明顺序浅合并语义令牌分组（后声明覆盖先声明） */
export function mergeModeTokens(theme: ThemeDescriptor, mode: string, load: (file: string) => TokenFile): TokenFile {
  const merged: TokenFile = {};
  for (const file of selectModeFiles(theme, mode)) {
    for (const [group, value] of Object.entries(load(file))) {
      const prev = merged[group];
      merged[group] = prev && typeof prev === 'object' && value && typeof value === 'object'
        ? { ...(prev as object), ...(value as object) }
        : value;
    }
  }
  return merged;
}
