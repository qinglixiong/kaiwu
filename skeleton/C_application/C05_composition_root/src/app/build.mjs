// C05 应用宿主 · 交付构建：按剖面把「运行时 + 被挂载项目」装进 output/<entry>/，零依赖 node server.mjs 一条命令起。
import fs from 'node:fs';
import path from 'node:path';
import { discoverProjects, applyMount } from './discover.mjs';

function copyTree(src, dest, filter = () => true) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      if (!filter(path.join(src, e.name), e.name)) continue;
      copyTree(path.join(src, e.name), path.join(dest, e.name), filter);
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

const EXCLUDE_DIRS = new Set(['node_modules', '.git', 'data', 'tests', 'absorbed', 'dist', 'evidence', 'docs']);
const RUNTIME_LAYERS = [
  'A_client/A01_view',
  'A_client/A02_interaction',
  'A_client/A03_state',
  'A_client/A08_rendering',
  'A_client/A10_design_system',
  'C_application/C05_composition_root',
  'D_domain/D04_value_object',
  'D_domain/D06_invariant',
  'D_domain/D09_policy',
  'E_data/E02_orm',
  'E_data/E04_persistence',
];

export function buildDelivery({ rootDir, config, entry, outDir }) {
  const apps = config.apps ?? {};
  if (!entry || !apps[entry] || entry === 'dev') throw new Error(`build 需要 config.apps 里声明的剖面名（可选：${Object.keys(apps).filter((k) => k !== 'dev').join('、')}）`);
  const discovery = discoverProjects(path.join(rootDir, 'projects'));
  const mounted = applyMount(discovery.projects, apps[entry].mount ?? []);
  if (!mounted.length) throw new Error(`剖面 ${entry} 没有可挂载的项目`);
  const outRoot = path.resolve(rootDir, outDir ?? 'output', entry);
  fs.rmSync(outRoot, { recursive: true, force: true });
  fs.mkdirSync(outRoot, { recursive: true });

  const skeletonSrc = path.join(rootDir, 'skeleton');
  for (const layer of RUNTIME_LAYERS) {
    copyTree(path.join(skeletonSrc, layer), path.join(outRoot, 'skeleton', layer), (p, name) => !EXCLUDE_DIRS.has(name) && !name.endsWith('.test.mjs'));
  }

  // 独立项目可按 project.json.extraLayers 声明额外必需的骨架层（例如验收台项目需要 J10 产物）
  const extraLayers = new Set(mounted.flatMap((project) => project.extraLayers ?? []));
  for (const layer of extraLayers) {
    const rel = String(layer).replace(/^\.\//, '');
    if (!rel.startsWith('J_governance/')) throw new Error(`extraLayers 只允许声明治理层（J_governance/…），收到：${layer}`);
    copyTree(path.join(skeletonSrc, rel), path.join(outRoot, 'skeleton', rel), (p, name) => !EXCLUDE_DIRS.has(name) && !name.endsWith('.test.mjs'));
  }

  for (const project of mounted) {
    copyTree(project.rootDir, path.join(outRoot, 'projects', project.id), (p, name) => !EXCLUDE_DIRS.has(name));
  }

  const skeletonPkg = JSON.parse(fs.readFileSync(path.join(skeletonSrc, 'package.json'), 'utf8'));
  const imports = {};
  for (const [k, v] of Object.entries(skeletonPkg.imports ?? {})) imports[k] = `./skeleton/${String(v).replace(/^\.\//, '')}`;
  fs.writeFileSync(path.join(outRoot, 'package.json'), JSON.stringify({
    $comment: `交付产物：node server.mjs（剖面 ${entry}）`,
    private: true,
    type: 'module',
    imports,
  }, null, 2) + '\n');

  fs.copyFileSync(path.join(rootDir, 'shell.config.mjs'), path.join(outRoot, 'shell.config.mjs'));
  const serverSource = `// 交付入口：同域提供页面与 /api（剖面 ${entry}）
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import config from './shell.config.mjs';
import { createAppHost } from './skeleton/C_application/C05_composition_root/src/index.mjs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || config.dev?.port || 5180);
const host = process.env.HOST || '0.0.0.0';
const app = await createAppHost({
  rootDir,
  config,
  profileName: process.env.KAIWU_PROFILE || ${JSON.stringify(entry)},
  dataDir: process.env.KAIWU_DATA_DIR || path.join(rootDir, 'data'),
  host,
  port,
  onlyExisting: true,
});
const addr = await app.listen();
console.log(\`[开物] 剖面 ${entry} 交付运行：http://localhost:\${addr.port}\`);
`;
  fs.writeFileSync(path.join(outRoot, 'server.mjs'), serverSource);
  return { outRoot, projects: mounted.map((p) => p.id), entry };
}
