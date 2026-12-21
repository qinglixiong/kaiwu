/* 物理结构扫描：只产出「目录树节点元数据」，不读取、不渲染任何文件正文。
   目录树是仓库物理结构的唯一投影（skeleton/ + projects/ + 根 README.md）；正文归属各内容模块：
   - Markdown 文档正文归「文档树」提供者；
   - 生成视图/展台/设计系统/契约/交付各自归对应模块提供者；
   - 运行态与派生物（out/dist/.local、项目 data）与迁入保真存档不进树，保证产物只依赖受管内容（R-CN-02 可复现）。 */
import fs from 'node:fs';
import path from 'node:path';
import { TEXT_EXT, KIND_BY_EXT, formatBytes } from './core/util.mjs';

/* 运行态与派生物目录：不计入目录树，保证产物只依赖受管内容（R-CN-02 可复现）
   out=派生项目产物与 status.json · dist=生成器输出 · .local=本机密钥与发布记录 */
export const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', 'dist_bundle', '.local']);
const SKIP_FILES = new Set(['.DS_Store']);
/* 可读文本的行数只作为节点元信息；正文不从扫描器进入任何页面内容表 */
const LINE_COUNT_MAX = 400 * 1024;
const isLayerDir = (name) => /^[A-J]\d\d_/.test(name);

/* 空目录剪枝：Git 不跟踪空目录，若把本机残留空目录写进树，干净检出重建就会分叉（破坏 R-CN-02 可复现）。 */
function walk(dir, root, nodes, state) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh');
  });
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.gitignore') continue;
    const full = path.join(dir, e.name);
    const rel = path.relative(root, full).split(path.sep).join('/').normalize('NFC');
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || e.name === 'absorbed') continue; /* 迁入保真存档不进目录树（账本登记，见 example/absorb-headless/） */
      /* 项目运行态数据（projects/<id>/data）不进目录树；骨架层内标准 data 属受管源数据，保留 */
      if (e.name === 'data' && /^projects\/[^/]+\/data$/.test(rel)) continue;
      const node = { p: rel, t: e.name, d: 1, layer: state.inSkeleton && isLayerDir(e.name) ? e.name.slice(0, 3) : undefined };
      /* 项目目录显示项目标题；项目标记让显示名门禁按项目清单校验，而不是套骨架目录词典 */
      if (state.inProjects && /^projects\/[^/]+$/.test(rel)) {
        const mf = path.join(full, 'project.json');
        if (fs.existsSync(mf)) {
          try {
            const meta = JSON.parse(fs.readFileSync(mf, 'utf8'));
            if (meta && meta.title) node.cn = String(meta.title);
            node.project = true;
          } catch { /* 清单解析失败时保留目录名，由项目门禁报错 */ }
        }
      }
      if (rel === 'projects') node.cn = '项目';
      const at = nodes.length;
      nodes.push(node);
      walk(full, root, nodes, state);
      if (nodes.length === at + 1) nodes.splice(at, 1); // 空目录（无任何受管文件）不进树
      continue;
    }
    if (SKIP_FILES.has(e.name)) continue;
    const ext = path.extname(e.name).toLowerCase();
    const size = fs.statSync(full).size;
    const kind = KIND_BY_EXT[ext] || 'file';
    const node = { p: rel, t: e.name, d: 0, k: kind, s: size, size: formatBytes(size) };
    if (TEXT_EXT.has(ext) && size <= LINE_COUNT_MAX) {
      node.lines = fs.readFileSync(full, 'utf8').split('\n').length;
    }
    if (ext === '.png' || ext === '.jpg' || ext === '.webp') {
      node.k = 'image';
      node.binary = true;
    } else if (!TEXT_EXT.has(ext)) {
      node.binary = true;
    }
    nodes.push(node);
  }
}

export function scanRepo(repoRoot) {
  const nodes = [];
  for (const rootDirName of ['skeleton', 'projects']) {
    const root = path.join(repoRoot, rootDirName);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
    nodes.push({ p: rootDirName, t: rootDirName, d: 1, root: 1, ...(rootDirName === 'projects' ? { cn: '项目' } : {}) });
    walk(root, repoRoot, nodes, { inSkeleton: rootDirName === 'skeleton', inProjects: rootDirName === 'projects' });
  }
  // 仓库根文件：只纳入 README.md（其余根文档不属架构内容）
  for (const name of ['README.md']) {
    const full = path.join(repoRoot, name);
    if (!fs.existsSync(full)) continue;
    const stat = fs.statSync(full);
    const lines = stat.size <= LINE_COUNT_MAX ? fs.readFileSync(full, 'utf8').split('\n').length : undefined;
    nodes.push({ p: name, t: name, d: 0, k: 'doc', s: stat.size, size: formatBytes(stat.size), ...(lines ? { lines } : {}) });
  }
  return { nodes };
}