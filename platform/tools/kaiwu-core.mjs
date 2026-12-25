/**
 * Kaiwu 最小 Tooling Core：只做项目创建/检查/上下文/能力/契约，
 * 通过注入 run 与 fs 端口隔离运行环境；CLI 只做参数解析与打印。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyAsset, checkAssets, diffProjectAssets, upgradeAsset, uninstallAsset, loadAssetManifest } from './copy-asset.mjs';
import { buildAssetCatalog, REPO_ROOT } from './asset-catalog.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_DIR = path.join(HERE, 'templates/standalone');
const ID_RE = /^[a-z][a-z0-9-]{1,30}$/;

export function spawnRun(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: options.cwd, encoding: 'utf8', env: { ...process.env, ...(options.env ?? {}) } });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, item.name);
    if (item.isDirectory()) out.push(...listFiles(abs, base));
    else if (item.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function createKaiwuCore(options = {}) {
  const repoRoot = path.resolve(options.repoRoot ?? REPO_ROOT);
  const run = options.run ?? spawnRun;
  const nodeBin = options.nodeBin ?? process.execPath;
  const templates = path.join(repoRoot, 'platform/tools/templates/standalone');
  const manifestPath = path.join(repoRoot, 'platform/governance/standards/资产版本清单.json');

  function resolveProject(project) {
    if (!project) throw new Error('缺少项目路径或 id');
    const direct = path.resolve(repoRoot, project);
    const byPath = fs.existsSync(direct) && fs.statSync(direct).isDirectory() ? direct : null;
    const byId = path.join(repoRoot, 'projects', project);
    const dir = byPath ?? (fs.existsSync(byId) ? byId : null);
    if (!dir) throw new Error(`项目不存在：${project}`);
    return dir;
  }

  function assertTemplateReady(dir = templates) {
    if (!fs.existsSync(dir)) throw new Error(`模板目录不存在：${dir}`);
    if (!fs.existsSync(path.join(dir, 'check.mjs'))) throw new Error('模板缺少 check.mjs');
  }

  function createProject({ id, title, description = '', root = path.join(repoRoot, 'projects') } = {}) {
    if (!ID_RE.test(String(id ?? ''))) throw new Error(`项目 id 不合规：${JSON.stringify(id)}（小写英文开头，2-31 位，允许数字和连字符）`);
    const cleanTitle = String(title ?? '').trim() || id;
    const outRoot = path.resolve(root);
    const target = path.join(outRoot, id);
    if (fs.existsSync(target)) throw new Error(`项目目录已存在，拒绝覆盖：${target}`);
    assertTemplateReady(templates);
    // assets/project-gate 由权威资产源通过 copyAsset 安装，模板副本仅作只读参考，避免重复写入触发已存在冲突
    const files = listFiles(templates).filter((f) => !f.startsWith('assets/project-gate/'));
    fs.mkdirSync(target, { recursive: true });
    for (const rel of files) {
      const raw = fs.readFileSync(path.join(templates, rel), 'utf8');
      const replaced = raw.replaceAll('{{id}}', id).replaceAll('{{title}}', cleanTitle);
      const outRel = rel.endsWith('.tpl') ? rel.slice(0, -4) : rel;
      const abs = path.join(target, outRel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, replaced);
    }
    const source = path.join(repoRoot, 'platform/public/test-suites/project-gate');
    copyAsset(source, { project: target, as: 'project-gate', projectSide: 'frontend', manifest: loadAssetManifest(manifestPath), sourceRoot: repoRoot });
    return { id, title: cleanTitle, description, dir: target, files: [...files.map((f) => (f.endsWith('.tpl') ? f.slice(0, -4) : f)), 'assets/project-gate/.provenance.json'] };
  }

  function buildProject(project) {
    const dir = resolveProject(project);
    return { dir, ...run(nodeBin, ['build.mjs'], { cwd: dir }) };
  }

  function checkProject(project) {
    const dir = resolveProject(project);
    return { dir, ...run(nodeBin, ['check.mjs'], { cwd: dir }) };
  }

  function testProject(project, extra = []) {
    const dir = resolveProject(project);
    const testsDir = path.join(dir, 'tests');
    const files = fs.existsSync(testsDir)
      ? fs.readdirSync(testsDir).filter((name) => name.endsWith('.test.mjs')).sort().map((name) => `tests/${name}`)
      : [];
    if (!files.length && !extra.length) throw new Error(`项目没有测试文件：${project}`);
    return { dir, ...run(nodeBin, ['--disable-warning=ExperimentalWarning', '--test', ...files, ...extra], { cwd: dir }) };
  }

  function getContext(project) {
    const dir = resolveProject(project);
    const agents = fs.existsSync(path.join(dir, 'AGENTS.md')) ? fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8') : '';
    const pkg = readJson(path.join(dir, 'package.json'));
    const config = readJson(path.join(dir, 'project.config.json'));
    const contractsDir = path.join(dir, 'contracts');
    const contracts = fs.existsSync(contractsDir) ? fs.readdirSync(contractsDir).sort() : [];
    const assetsDir = path.join(dir, 'assets');
    const assets = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).filter((n) => !n.startsWith('.')).sort() : [];
    return [
      `# 项目上下文 · ${pkg?.name ?? path.basename(dir)}`,
      '',
      `- 路径：${path.relative(repoRoot, dir) || dir}`,
      `- 消费侧：${config?.consumerSide ?? '未声明'}`,
      `- 能力包：${assets.join('、') || '无'}`,
      `- 契约文件：${contracts.join('、') || '无'}`,
      '',
      '## 项目入口（AGENTS.md）',
      '',
      agents.trim() || '（缺失 AGENTS.md；请先补齐后再让 AI 开发）',
      '',
      '## 最小验证命令',
      '',
      '```bash',
      'node build.mjs',
      'node check.mjs',
      'node --test tests/*.test.mjs',
      '```',
    ].join('\n');
  }

  function listCapabilities() {
    return buildAssetCatalog({ repoRoot });
  }

  function capabilityStatus(project) {
    const dir = resolveProject(project);
    const manifest = loadAssetManifest(manifestPath);
    return { dir, ...checkAssets(dir, { manifest }) };
  }

  function diffCapability(project, asset) {
    const dir = resolveProject(project);
    return diffProjectAssets(dir, asset, { sourceRoot: repoRoot });
  }

  function addCapability(project, source) {
    const dir = resolveProject(project);
    const sourceAbs = path.resolve(repoRoot, source);
    const manifest = loadAssetManifest(manifestPath);
    const result = copyAsset(sourceAbs, { project: dir, manifest, sourceRoot: repoRoot });
    return { dir, ...result };
  }

  function upgradeCapability(project, asset, { apply = false } = {}) {
    const dir = resolveProject(project);
    const manifest = loadAssetManifest(manifestPath);
    return upgradeAsset(dir, asset, { apply, manifest, sourceRoot: repoRoot });
  }

  function checkContracts(project) {
    const dir = resolveProject(project);
    const contractsDir = path.join(dir, 'contracts');
    const problems = [];
    if (!fs.existsSync(contractsDir)) return { dir, ok: false, problems: ['缺少 contracts/ 目录'] };
    const files = fs.readdirSync(contractsDir).filter((f) => fs.statSync(path.join(contractsDir, f)).isFile());
    for (const file of files) {
      if (file.endsWith('.json')) {
        if (!readJson(path.join(contractsDir, file))) problems.push(`JSON 解析失败：contracts/${file}`);
      }
    }
    const types = path.join(contractsDir, 'types.d.ts');
    if (!fs.existsSync(types)) problems.push('缺少 contracts/types.d.ts');
    return { dir, ok: problems.length === 0, problems, files: files.sort() };
  }

  return {
    repoRoot,
    createProject,
    buildProject,
    checkProject,
    testProject,
    getContext,
    listCapabilities,
    capabilityStatus,
    diffCapability,
    addCapability,
    upgradeCapability,
    uninstallCapability(project, asset, options = {}) {
      const dir = resolveProject(project);
      return uninstallAsset(dir, asset, { sourceRoot: repoRoot, ...options });
    },
    checkContracts,
  };
}