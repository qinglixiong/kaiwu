export function run(name: string): string {
  return `{{title}} / ${name.trim() || 'guest'}`;
}
