/* 通用小工具：转义、稳定序列化、文件类型判定。无第三方依赖。 */
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const attr = (s) => esc(s).replace(/"/g, '&quot;');

export const TEXT_EXT = new Set([
  '.md', '.json', '.mjs', '.js', '.ts', '.css', '.html', '.svg', '.txt', '.yml', '.yaml', '.sh', '.py',
]);

export const KIND_BY_EXT = {
  '.md': 'doc',
  '.json': 'data',
  '.css': 'style',
  '.mjs': 'code',
  '.js': 'code',
  '.ts': 'code',
  '.html': 'markup',
  '.svg': 'icon',
  '.txt': 'text',
  '.png': 'image',
  '.jpg': 'image',
  '.webp': 'image',
};

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export const json = (v) => JSON.stringify(v);
