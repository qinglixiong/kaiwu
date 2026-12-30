/**
 * 产品通用静态页面写出器：把已渲染好的 HTML 写入调用方指定目录的安全相对路径。
 * 不依赖控制台路由/模块注册，不在模块加载时做任何文件写入。
 */
import fs from 'node:fs';
import path from 'node:path';

export interface StaticPageInput {
  /** 输出相对路径（例如 `index.html` 或 `about/index.html`）；禁止越界与绝对路径。 */
  readonly path: string;
  readonly html: string;
}

export interface ExportStaticPagesResult {
  readonly files: readonly string[];
  readonly out: string;
}

export function exportStaticPages(
  pages: readonly StaticPageInput[],
  outDir: string,
): ExportStaticPagesResult {
  const out = path.resolve(outDir);
  const written: string[] = [];
  for (const page of pages) {
    const normalized = page.path.replace(/\\/g, '/');
    if (!normalized || normalized.startsWith('/') || normalized.includes('\0')) {
      throw new Error(`Unsafe static page path: ${page.path}`);
    }
    const segments = normalized.split('/');
    if (segments.some((s) => s === '' || s === '.' || s === '..')) {
      throw new Error(`Unsafe static page path (dot or empty segment): ${page.path}`);
    }
    const target = path.resolve(out, ...segments);
    if (!target.startsWith(out + path.sep)) throw new Error(`Static page escapes output directory: ${page.path}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, page.html, 'utf8');
    written.push(target);
  }
  return { files: written.sort(), out };
}
