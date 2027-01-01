export declare const LAYOUT_TRACK_KINDS: readonly ['fixed', 'flex', 'auto', 'bounded', 'capped'];
export type LayoutTrackKind = 'fixed' | 'flex' | 'auto' | 'bounded' | 'capped';
export type LayoutTrack =
  | { readonly kind: 'fixed'; readonly px: number }
  | { readonly kind: 'flex'; readonly weight: number; readonly min?: number }
  | { readonly kind: 'auto'; readonly min?: number }
  | { readonly kind: 'bounded'; readonly min: number; readonly max: number }
  | { readonly kind: 'capped'; readonly max: number };
export declare const LAYOUT_WIDTH_STEPS: readonly ['narrow', 'medium', 'wide', 'fluid'];
export type LayoutWidthStep = 'narrow' | 'medium' | 'wide' | 'fluid';
export declare const LAYOUT_WIDTH_STEP_PX: Readonly<Record<LayoutWidthStep, number>>;
export declare const LAYOUT_BREAKPOINTS: readonly ['desktop', 'tablet', 'mobile'];
export type LayoutBreakpoint = 'desktop' | 'tablet' | 'mobile';
export declare const LAYOUT_BREAKPOINT_MIN_WIDTH: Readonly<Record<LayoutBreakpoint, number>>;
export declare const LAYOUT_GAP_PX = 0;
export interface LayoutTrackValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}
export interface LayoutRegionRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly columnSpan: number;
  readonly rowSpan: number;
}
export interface LayoutGridSize {
  readonly width: number;
  readonly height: number;
  readonly gap?: number;
}
export declare function validateLayoutTracks(value: unknown, field?: string): LayoutTrackValidation;
export declare function layoutTrackCss(track: LayoutTrack): string;
export declare function layoutTracksCss(tracks: readonly LayoutTrack[]): string;
export declare function layoutTrackIsFlexible(track: LayoutTrack): boolean;
export declare function resolveLayoutTracks(
  tracks: readonly LayoutTrack[],
  available: number,
  contentSizes?: readonly number[],
): readonly number[];
export declare function resolveLayoutRegions(
  areas: readonly string[],
  columns: readonly LayoutTrack[],
  rows: readonly LayoutTrack[],
  size: LayoutGridSize,
  contentSizes?: { readonly columns?: readonly number[]; readonly rows?: readonly number[] },
): readonly LayoutRegionRect[];
export declare function layoutBreakpointOf(viewportWidth: number): LayoutBreakpoint;
export declare function layoutWidthStepPx(step: LayoutWidthStep): number;
