// C05 应用宿主 · 浏览器运行时资产显式声明（单一事实源）
// 路由 /framework/<layer>/<path> 的文件系统来源、构建时必带清单。
// 为什么需要：/framework/* 由浏览器 URL、`<script src>`、`<link href>` 或宿主 fs.readFileSync 访问，
// 不走 Node/JS 的 import 闭包；仅靠 import 可达性裁剪会漏掉浏览器入口（standard.mjs / hydrate.mjs / look.css）。
// 约定：平台运行时代码不得新增非字面量动态 import 猜文件；需要按路径/URL 加载的资源必须登记在本文件。
import fs from 'node:fs';
import path from 'node:path';

/** URL 前缀层 → 平台内目录（相对 platform/）。 */
export const FRAMEWORK_ROUTE_MOUNTS = Object.freeze({
  a01: 'app-shell/A01_view/src',
  a05: 'client-runtime/A05_compute/src',
  a08: 'design-system/A08_rendering/src',
  a10: 'design-system/A10_design_system',
});

/** A10 运行时子集：只带浏览器/宿主运行时会读取的资产，不带 docs/tests/dist/absorbed/guidelines/templates。 */
export const A10_RUNTIME_SUBDIRS = Object.freeze(['tokens', 'themes', 'components', 'shells', 'icons', 'src', 'registry', 'geometry']);
const A10_RUNTIME_PATTERNS = [
  /^tokens\/generated\/.+$/,
  /^components\/.+\.css$/,
  /^shells\/.+\.(css|mjs|js)$/,
  /^icons\/svg\/.+$/,
  /^(src|registry|geometry)\/.+$/,
];

function runtimeAllowed(layer, rel) {
  if (rel.split('/').includes('tests') || rel.endsWith('.test.mjs')) return false;
  if (layer !== 'a10') return true;
  if (rel.startsWith('shells/') && rel.split('/').includes('tests')) return false;
  return A10_RUNTIME_PATTERNS.some((re) => re.test(rel));
}

function walkFiles(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'data', 'out', 'dist', 'absorbed', 'evidence', '.DS_Store'].includes(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(abs, base, out);
    else if (e.isFile()) out.push(abs);
  }
  return out;
}

/** URL 路径 → { layer, rel（层内相对路径） }；不在框架路由内返回 null。 */
export function parseFrameworkUrl(urlPath) {
  let p = String(urlPath || '');
  const q = p.indexOf('?');
  if (q !== -1) p = p.slice(0, q);
  if (!p.startsWith('/framework/')) return null;
  const rest = p.slice('/framework/'.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const layer = rest.slice(0, slash);
  const rel = rest.slice(slash + 1);
  if (!FRAMEWORK_ROUTE_MOUNTS[layer] || !rel || rel.split('/').includes('..')) return null;
  return { layer, rel };
}

/** 把 /framework/* URL 解析为 platformDir 下真实文件绝对路径；不存在或不在运行时清单内返回 null。 */
export function resolveFrameworkFile(platformDir, urlPath) {
  const parsed = parseFrameworkUrl(urlPath);
  if (!parsed) return null;
  const { layer, rel } = parsed;
  if (!runtimeAllowed(layer, rel)) return null;
  const dir = path.join(platformDir, FRAMEWORK_ROUTE_MOUNTS[layer]);
  const abs = path.resolve(dir, rel);
  if (abs !== dir && !abs.startsWith(dir + path.sep)) return null;
  try {
    return fs.statSync(abs).isFile() ? abs : null;
  } catch { return null; }
}

/** 框架路由层 → 归属 System 与 repo 相对层目录（供模块/层记录与闭包校验）。 */
export function frameworkLayerInfo(layer) {
  const mount = FRAMEWORK_ROUTE_MOUNTS[layer];
  if (!mount) return null;
  const layerPath = `platform/${mount.replace(/\/src$/, '')}`;
  return { layer, system: mount.split('/')[0], layerPath };
}

/** 构建时必须携带的浏览器运行时资产（repo 相对路径 + 对应 URL）。 */
export function runtimeAssetEntries(rootDir) {
  const platformDir = path.join(rootDir, 'platform');
  const entries = [];
  for (const [layer, mount] of Object.entries(FRAMEWORK_ROUTE_MOUNTS)) {
    const dir = path.join(platformDir, mount);
    const files = layer === 'a10'
      ? A10_RUNTIME_SUBDIRS.flatMap((sub) => walkFiles(path.join(dir, sub)))
      : walkFiles(dir);
    for (const abs of files) {
      const rel = path.relative(dir, abs).split(path.sep).join('/');
      if (!runtimeAllowed(layer, rel)) continue;
      entries.push({
        layer,
        rel,
        url: `/framework/${layer}/${rel}`,
        relPath: path.relative(rootDir, abs).split(path.sep).join('/'),
        absPath: abs,
      });
    }
  }
  return entries.sort((a, b) => a.url.localeCompare(b.url));
}
