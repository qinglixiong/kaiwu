export function formatTitle(input: string): string {
  const trimmed = input.trim();
  return trimmed ? trimmed : 'untitled';
}
