export interface ShellStateOptions {
  viewportWidth?: number; viewportHeight?: number; railCollapsed?: boolean;
  rightOpen?: boolean; railPreferred?: number; rightRatio?: number;
}
export interface ShellState {
  mode: 'docked' | 'drawer';
  regions: readonly string[];
  railWidth: number;
  grid: { columns: string; rows: string; areas: string };
  rightBox: { top: number; bottom: number; left: number | null; right: number | null; width: number | null } | null;
}
export declare const REGIONS: readonly string[];
export declare const GEOMETRY: Readonly<Record<string, unknown>>;
export declare const GEOMETRY_VARS: Readonly<Record<string, readonly string[]>>;
export declare function geometryValue(path: readonly string[]): unknown;
export declare function isDrawer(viewportWidth: number, breakpoint?: number): boolean;
export declare function railWidth(collapsed: boolean, preferred?: number): number;
export declare function gridTemplate(opts?: { collapsed?: boolean; drawer?: boolean }): { columns: string; rows: string; areas: string };
export declare function rightOverlayBox(opts: { viewportWidth: number; viewportHeight: number; ratio?: number; drawer?: boolean }): { top: number; bottom: number; left: number | null; right: number | null; width: number | null };
export declare function createShellState(opts?: ShellStateOptions): ShellState;
