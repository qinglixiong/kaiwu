export function formatGreeting(name: string): string {
  const trimmed = name.trim();
  return trimmed ? `你好，${trimmed}` : '你好，访客';
}
