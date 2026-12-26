import path from 'node:path';
import { caseFoldPathSegment, parseProjectRelativePath } from '../core/location-path.ts';

export type { ParsedProjectPath } from '../core/location-path.ts';
export { caseFoldPathSegment, parseProjectRelativePath };

export function toNativePath(root: string, segments: readonly string[]): string {
  return segments.length === 0 ? root : path.join(root, ...segments);
}

/** Segment-aware containment; never use a string-prefix check for filesystem boundaries. */
export function isPathWithin(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}
