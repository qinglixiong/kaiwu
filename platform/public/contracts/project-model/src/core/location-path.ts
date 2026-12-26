export interface ParsedProjectPath {
  readonly segments: readonly string[];
}

/** Validate a normalized POSIX-relative path before converting it to a host path. */
export function parseProjectRelativePath(
  value: string,
  allowProjectRoot = false,
): ParsedProjectPath | undefined {
  if (value.length === 0 || value.includes('\\') || value.includes('\0') || value.startsWith('/')) return undefined;
  if (value === '.') return allowProjectRoot ? { segments: [] } : undefined;
  if (value.endsWith('/') || value.includes('//')) return undefined;
  const segments = value.split('/');
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) return undefined;
  return { segments };
}

export function caseFoldPathSegment(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase('en-US');
}

