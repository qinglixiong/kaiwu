import { parseProjectRelativePath } from './location-path.ts';

export interface PortableGlob {
  readonly source: string;
  matches(relativePath: string): boolean;
}

function escapeRegex(value: string): string {
  const metacharacters = new Set(['.', '+', '^', '$', '{', '}', '(', ')', '|', '[', ']', '\\']);
  return [...value].map((character) =>
    metacharacters.has(character) ? '\\' + character : character,
  ).join('');
}

function compileSegment(segment: string): string | undefined {
  let output = '';
  for (let index = 0; index < segment.length; index += 1) {
    const character = segment[index]!;
    if (character === '*') {
      output += '[^/]*';
    } else if (character === '?') {
      output += '[^/]';
    } else if (character === '[') {
      const close = segment.indexOf(']', index + 1);
      if (close < 0) return undefined;
      let members = segment.slice(index + 1, close);
      const negated = members.startsWith('!');
      if (negated) members = members.slice(1);
      if (members.length === 0 || members.includes('[') || members.includes('!') || members.includes('/') || members.includes('\\')) {
        return undefined;
      }
      // This portable subset enumerates characters; ranges and regex syntax are intentionally unsupported.
      if ([...members].some((item) => !/^[A-Za-z0-9._@+]$/.test(item))) return undefined;
      const escaped = members.replace(/-/g, '\\-');
      output += negated ? '[^/' + escaped + ']' : '[' + escaped + ']';
      index = close;
    } else {
      output += escapeRegex(character);
    }
  }
  return output;
}

/** Compile the frozen Kaiwu glob subset; never delegate to shell or regex input. */
export function compilePortableGlob(source: string): PortableGlob | undefined {
  const parsed = parseProjectRelativePath(source, false);
  const hasExtglob = ['@(', '+(', '?(', '*(', '!('].some((token) => source.includes(token));
  if (parsed === undefined || source.startsWith('!') || source.startsWith('~') || source.includes('{') || source.includes('}') || hasExtglob) return undefined;

  const segments: string[] = [];
  for (const segment of parsed.segments) {
    if (segment.includes('**') && segment !== '**') return undefined;
    if (segment === '**' && segments.at(-1) === '**') continue;
    segments.push(segment);
  }

  let expression = '^';
  if (segments.length === 1 && segments[0] === '**') {
    expression += '(?:[^/]+(?:/|$))*';
  } else {
    segments.forEach((segment, index) => {
      if (segment === '**') {
        if (index === 0) expression += '(?:[^/]+/)*';
        else if (index === segments.length - 1) expression += '(?:/[^/]+)*';
        else expression += '(?:/[^/]+)*/';
        return;
      }
      if (index > 0 && segments[index - 1] !== '**') expression += '/';
      const compiled = compileSegment(segment);
      if (compiled === undefined) return;
      expression += compiled;
    });
  }

  // Reject malformed character classes before constructing the expression.
  if (segments.some((segment) => compileSegment(segment) === undefined && segment !== '**')) return undefined;
  expression += '$';
  let matcher: RegExp;
  try {
    matcher = new RegExp(expression, 'u');
  } catch {
    return undefined;
  }
  return Object.freeze({
    source,
    matches(relativePath: string): boolean {
      return matcher.test(relativePath);
    },
  });
}

export function matchesLocationPatterns(
  relativePath: string,
  include: readonly PortableGlob[],
  exclude: readonly PortableGlob[],
): boolean {
  if (exclude.some((pattern) => pattern.matches(relativePath))) return false;
  return include.length === 0 || include.some((pattern) => pattern.matches(relativePath));
}
