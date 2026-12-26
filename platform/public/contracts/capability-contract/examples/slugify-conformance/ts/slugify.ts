/**
 * kaiwu.text.slugify — TypeScript side of the cross-language conformance example.
 *
 * The algorithm is intentionally identical to `py/slugify.py`:
 * NFKD normalize → drop combining marks → lowercase → collapse non-[a-z0-9] runs into single hyphens → trim hyphens.
 * Keep both implementations in sync; the shared suite is the single source of truth for behaviour.
 */
export interface SlugifyInput {
  readonly text: string;
}

export interface SlugifyOutput {
  readonly slug: string;
}

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function handleSlugify(input: SlugifyInput): SlugifyOutput {
  return { slug: slugify(input.text) };
}
