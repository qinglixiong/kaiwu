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
  'app-shell/A01_view',
  'design-system/A02_interaction',
  'client-runtime/A03_state',
  'design-system/A08_rendering',
  'design-system/A10_design_system',
  'host/C05_composition_root',
  'resource-engine/D04_value_object',
  'resource-engine/D06_invariant',
  'iam/D09_policy',
  'data/E02_orm',
  'data/E04_persistence',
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

  const platformSrc = path.join(rootDir, 'platform');
  for (const layer of RUNTIME_LAYERS) {
    copyTree(path.join(platformSrc, layer), path.join(outRoot, 'platform', layer), (p, name) => !EXCLUDE_DIRS.has(name) && !name.endsWith('.test.mjs'));
  }

  // 独立项目可按 project.json.extraLayers 声明额外必需的骨架层（例如验收台项目需要 J10 产物）
  const extraLayers = new Set(mounted.flatMap((project) => project.extraLayers ?? []));
  for (const layer of extraLayers) {
    const rel = String(layer).replace(/^\.\//, '');
    if (!rel.startsWith('governance/')) throw new Error(`extraLayers 只允许声明治理系统下的层（governance/…），收到：${layer}`);
    copyTree(path.join(platformSrc, rel), path.join(outRoot, 'platform', rel), (p, name) => !EXCLUDE_DIRS.has(name) && !name.endsWith('.test.mjs'));
  }

  for (const project of mounted) {
    copyTree(project.rootDir, path.join(outRoot, 'projects', project.id), (p, name) => !EXCLUDE_DIRS.has(name));
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const imports = { ...(rootPkg.imports ?? {}) };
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
import { createAppHost } from './platform/host/C05_composition_root/src/index.mjs';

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
