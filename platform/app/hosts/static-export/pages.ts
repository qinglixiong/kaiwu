/**
 * 产品通用静态页面写出器：把已渲染好的 HTML 写入调用方指定目录的安全相对路径。
 * 不依赖控制台路由/模块注册，不在模块加载时做任何文件写入。
 * 逐级用 lstat 校验已存在的目录段与目标文件，拒绝跟随符号链接写出输出目录之外。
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

function lstatIfExists(p: string): fs.Stats | null {
  try {
    return fs.lstatSync(p);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export function exportStaticPages(
  pages: readonly StaticPageInput[],
  outDir: string,
): ExportStaticPagesResult {
  const out = path.resolve(outDir);
  const rootStat = lstatIfExists(out);
  if (rootStat && (rootStat.isSymbolicLink() || !rootStat.isDirectory())) {
    throw new Error(`Static export output directory must be a real directory, not a symlink: ${outDir}`);
  }
  if (!rootStat) fs.mkdirSync(out, { recursive: true });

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
    let cur = out;
    for (let i = 0; i < segments.length; i++) {
      cur = path.join(cur, segments[i]!);
      const st = lstatIfExists(cur);
      const isLast = i === segments.length - 1;
      if (!isLast) {
        if (st) {
          if (st.isSymbolicLink() || !st.isDirectory()) {
            throw new Error(`Static page parent path is a symlink or non-directory: ${cur}`);
          }
        } else {
          fs.mkdirSync(cur);
        }
      } else if (st && st.isSymbolicLink()) {
        throw new Error(`Static page target file is a symlink (refusing to follow): ${cur}`);
      }
    }
    fs.writeFileSync(cur, page.html, 'utf8');
    written.push(cur);
  }
  return { files: written.sort(), out };
}
