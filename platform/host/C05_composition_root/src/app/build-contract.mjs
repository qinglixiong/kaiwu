// C05 构建契约内核：平台依赖锁、拓扑分段、构建前兼容校验、制品清单与许可证/NOTICES/SBOM。
// 与 contracts/D08_port/contracts/build-delivery.md 对齐；纯函数/零运行时副作用，供 C05 buildDelivery 与 I04 工具共用。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const SEGMENT_MANIFEST_SCHEMA = 'kaiwu.segment-manifest/1';
export const ARTIFACT_MANIFEST_SCHEMA = 'kaiwu.artifact-manifest/1';
export const PLATFORM_LOCK_SCHEMA = 'kaiwu.platform-lock/1';

export class BuildError extends Error {
  constructor(code, message, detail = undefined) {
    super(message);
    this.name = 'BuildError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}

/** 拓扑 → 分段布局（与 delivery/I01_build/src/artifact-layout.mjs 对账；测试逐拓扑比对防漂移）。 */
export const TOPOLOGY_SEGMENTS = Object.freeze({
  'client-only': Object.freeze([Object.freeze({ id: 'web', kind: 'static' })]),
  function: Object.freeze([Object.freeze({ id: 'web', kind: 'static' }), Object.freeze({ id: 'api', kind: 'function' })]),
  'edge-function': Object.freeze([Object.freeze({ id: 'web', kind: 'static' }), Object.freeze({ id: 'api', kind: 'edge-function' })]),
  'full-integrated': Object.freeze([Object.freeze({ id: 'server', kind: 'server' })]),
  'full-separated': Object.freeze([Object.freeze({ id: 'web', kind: 'static' }), Object.freeze({ id: 'api', kind: 'server' })]),
});

export const TOPOLOGY_IDS = Object.freeze(Object.keys(TOPOLOGY_SEGMENTS));

const CARRIER_BY_TOPOLOGY = Object.freeze({
  'client-only': 'static',
  function: 'serverless',
  'edge-function': 'edge',
  'full-integrated': 'vm',
  'full-separated': 'vm',
});

const TOPOLOGY_ALIAS = Object.freeze({ integrated: 'full-integrated', separated: 'full-separated' });

export function stableStringify(value) {
  return JSON.stringify(value, (key, val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return Object.keys(val).sort().reduce((out, k) => { out[k] = val[k]; return out; }, {});
    }
    return val;
  }, 2) + '\n';
}

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function sha256File(file) {
  return sha256Buffer(fs.readFileSync(file));
}

export function listFiles(dir, filter = () => true, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (!filter(abs, e.name)) continue;
    if (e.isDirectory()) listFiles(abs, filter, acc);
    else if (e.isFile()) acc.push(abs);
  }
  return acc;
}

export function readOutputEntries(outRoot) {
  return listFiles(outRoot)
    .map((f) => ({ rel: path.relative(outRoot, f).split(path.sep).join('/'), sha: sha256File(f), bytes: fs.statSync(f).size }))
    .sort((a, b) => a.rel.localeCompare(b.rel));
}

export function digestEntries(entries) {
  const canon = entries.map((e) => `${e.rel}\0${e.sha}\n`).join('');
  return sha256Buffer(canon);
}

export function hashOutputTree(entries, { excludeNames = ['manifest.json'] } = {}) {
  const kept = entries.filter((e) => !excludeNames.includes(path.basename(e.rel)));
  return {
    contentHash: digestEntries(kept),
    files: kept.length,
    bytes: kept.reduce((sum, e) => sum + e.bytes, 0),
  };
}

export function resolveBuildTopology({ topology, config } = {}) {
  const raw = topology ?? config?.deploy?.topology ?? config?.dev?.topology ?? 'full-integrated';
  const normalized = TOPOLOGY_ALIAS[raw] ?? String(raw);
  if (!TOPOLOGY_IDS.includes(normalized)) {
    throw new BuildError('BUILD_TOPOLOGY_UNKNOWN', `未知构建拓扑：${String(raw)}（允许：${TOPOLOGY_IDS.join(' / ')}）`);
  }
  return normalized;
}

export function readDeploymentMatrix(rootDir) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, 'platform/governance/J02_docs/部署特性矩阵.json'), 'utf8'));
}

function carrierFor({ topology, deployment, config }) {
  const explicit = deployment?.carrier ?? config?.deploy?.carrier;
  if (explicit) return explicit;
  return CARRIER_BY_TOPOLOGY[topology] ?? 'vm';
}

function violationOf(provides, requires, label) {
  if (!requires || typeof requires !== 'object') return [];
  const errors = [];
  for (const [key, want] of Object.entries(requires)) {
    if (want === undefined || want === null || want === false) continue;
    const have = provides[key];
    if (have === true) continue;
    if (have === false) errors.push(`${label} 需要能力 ${key}，载体 provides=false`);
    else errors.push(`${label} 需要能力 ${key}，载体 provides=${have ?? 'unknown'}（未核实不得猜）`);
  }
  return errors;
}

/**
 * D2 构建前兼容校验：拓扑/载体决定可提供能力，项目声明的适配器/能力必须 requires ⊆ provides。
 * 不兼容或 unknown 一律 fail-fast，不产生任何输出。
 */
export function validateBuildCompatibility({ rootDir, config, mounted, topology, deployment }) {
  const matrix = readDeploymentMatrix(rootDir);
  const topo = matrix.topologies.find((t) => t.id === topology);
  if (!topo) throw new BuildError('BUILD_TOPOLOGY_UNKNOWN', `拓扑 ${topology} 不在部署特性矩阵`);
  const carrierId = carrierFor({ topology, deployment, config });
  const carrier = matrix.hostingForms.find((h) => h.id === carrierId);
  if (!carrier) throw new BuildError('BUILD_CARRIER_UNKNOWN', `未知载体：${carrierId}（允许：${matrix.hostingForms.map((h) => h.id).join(' / ')}）`);
  const provides = carrier.provides ?? {};
  const errors = [];
  const wantProcess = topo.hasServer ? topo.serverKind : 'none';
  if (provides.processModel !== wantProcess) {
    errors.push(`拓扑 ${topology} 需要 processModel=${wantProcess}，载体 ${carrierId} provides=${provides.processModel ?? 'unknown'}`);
  }
  if (!topo.hasServer && provides.browser !== true) errors.push(`纯客户端拓扑需要 browser=true，载体 ${carrierId} provides=${provides.browser ?? 'unknown'}`);
  const sources = [deployment, config?.deploy, ...mounted.map((p) => readProjectJson(p)?.deployment)].filter(Boolean);
  let checkedAdapters = 0;
  for (const src of sources) {
    errors.push(...violationOf(provides, src.requires, `部署声明(${carrierId})`));
    for (const inst of src.adapters ?? []) {
      checkedAdapters += 1;
      errors.push(...violationOf(provides, inst.requires ?? {}, `适配器 ${inst.port ?? '?'}/${inst.adapter ?? inst.engine ?? '?'}`));
    }
  }
  if (errors.length) throw new BuildError('BUILD_INCOMPATIBLE', `构建前兼容性校验失败（拓扑 ${topology} × 载体 ${carrierId}）：${errors.join('；')}`, { errors });
  return { topology, carrier: carrierId, provides, checkedAdapters };
}

function readProjectJson(project) {
  try { return JSON.parse(fs.readFileSync(path.join(project.rootDir, 'project.json'), 'utf8')); } catch { return {}; }
}

function readGitCommit(rootDir) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return 'unknown'; }
}

function lockSystemRows(catalog) {
  return (catalog.entities || [])
    .filter((e) => e.kind === 'System')
    .map((e) => ({ name: e.metadata.name, version: e.spec.version, lifecycle: e.spec.lifecycle }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function lockSourceDigest(catalog) {
  return sha256Buffer(stableStringify({ catalogSchema: catalog.schema, systems: lockSystemRows(catalog) }));
}

export function generatePlatformLock({ rootDir, catalog, commit }) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  return {
    schema: PLATFORM_LOCK_SCHEMA,
    platform: {
      name: pkg.name ?? 'kaiwu',
      version: pkg.version ?? '0.0.0',
      catalogSchema: catalog.schema,
      commit: commit ?? readGitCommit(rootDir),
      sourceDigest: lockSourceDigest(catalog),
    },
    systems: lockSystemRows(catalog),
  };
}

export function lockDigest(lock) {
  return sha256Buffer(stableStringify(lock));
}

export function validatePlatformLock({ lock, catalog, declaredSystems = [] }) {
  const errors = [];
  if (!lock || typeof lock !== 'object') return ['平台依赖锁必须是对象'];
  if (lock.schema !== PLATFORM_LOCK_SCHEMA) errors.push(`锁 schema 应为 ${PLATFORM_LOCK_SCHEMA}（实际 ${String(lock.schema)}）`);
  const p = lock.platform;
  if (!p || !p.name || !p.version || !p.sourceDigest) errors.push('锁缺少 platform.name/version/sourceDigest');
  else if (p.sourceDigest !== lockSourceDigest(catalog)) errors.push('锁 sourceDigest 与当前软件目录系统版本不一致（请重新生成 platform.lock.json）');
  const want = lockSystemRows(catalog);
  const got = Array.isArray(lock.systems) ? lock.systems : [];
  if (stableStringify(got) !== stableStringify(want)) errors.push('锁 systems 与 catalog 系统版本/生命周期不一致（请重新生成 platform.lock.json）');
  const names = new Set(got.map((s) => s.name));
  for (const name of declaredSystems) if (!names.has(name)) errors.push(`项目声明系统 ${name} 不在平台依赖锁内`);
  return errors;
}

export function readPlatformLock(rootDir, catalog, declaredSystems = []) {
  const file = path.join(rootDir, 'platform.lock.json');
  if (!fs.existsSync(file)) throw new BuildError('BUILD_LOCK_MISSING', `缺少平台依赖锁：platform.lock.json（运行 node platform/delivery/I04_artifact/src/lockfile.mjs --write 生成）`);
  let lock;
  try { lock = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new BuildError('BUILD_LOCK_INVALID', `平台依赖锁 JSON 无法解析：${e.message}`); }
  const errors = validatePlatformLock({ lock, catalog, declaredSystems });
  if (errors.length) throw new BuildError('BUILD_LOCK_INVALID', `平台依赖锁校验失败：${errors.join('；')}`, { errors });
  return lock;
}

/** 系统传递依赖闭包（catalog dependsOn 的 system:kaiwu/<name>）。 */
export function systemClosure(catalog, seeds) {
  const byName = new Map((catalog.entities || []).filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e]));
  const out = new Set();
  const queue = [...seeds];
  while (queue.length) {
    const name = queue.shift();
    if (out.has(name)) continue;
    const ent = byName.get(name);
    if (!ent) throw new BuildError('BUILD_SYSTEM_UNKNOWN', `系统 ${name} 不在 catalog.json`);
    out.add(name);
    for (const dep of ent.spec?.dependsOn ?? []) {
      const m = String(dep).match(/^system:kaiwu\/([a-z0-9-]+)$/);
      if (m) queue.push(m[1]);
    }
  }
  return [...out].sort();
}

function detectLicense(rootDir) {
  const file = path.join(rootDir, 'LICENSE');
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/GNU AFFERO GENERAL PUBLIC LICENSE/i.test(text)) return 'AGPL-3.0-only';
  if (/MIT License/i.test(text)) return 'MIT';
  return 'UNKNOWN';
}

function scanThirdPartyDeps(rootDir, pkg) {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.optionalDependencies ?? {}) };
  return Object.entries(deps).map(([name, version]) => ({ name, version: String(version) }));
}

export function buildLicenseBundle({ rootDir, catalog, carriedSystems = [] }) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const license = detectLicense(rootDir);
  const deps = scanThirdPartyDeps(rootDir, pkg);
  const systems = (catalog.entities || [])
    .filter((e) => e.kind === 'System')
    .map((e) => ({ name: e.metadata.name, version: e.spec.version, lifecycle: e.spec.lifecycle }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const licenses = [
    { name: '麒麟平台源码许可', identifier: license, scope: 'platform' },
    ...deps.map((d) => ({ name: d.name, identifier: 'declared-dependency', scope: 'third-party' })),
  ];
  const notices = [
    `${pkg.name ?? 'kaiwu'} 制品许可证与第三方声明（NOTICES）`,
    `平台许可：${license}`,
    `平台版本：${pkg.version ?? '0.0.0'}`,
    `携带系统：${carriedSystems.length ? carriedSystems.join('、') : '（无）'}`,
    `全部系统版本：${systems.map((s) => `${s.name}@${s.version}`).join(' ')}`,
    `第三方依赖：${deps.length ? deps.map((d) => `${d.name}@${d.version}`).join(' ') : '无（零第三方运行时依赖）'}`,
    '',
  ].join('\n');
  const sbom = {
    schema: 'kaiwu.sbom/1',
    platform: { name: pkg.name ?? 'kaiwu', version: pkg.version ?? '0.0.0', license },
    components: [
      { type: 'application', name: pkg.name ?? 'kaiwu', version: pkg.version ?? '0.0.0', licenses: [license] },
      ...systems.filter((s) => carriedSystems.includes(s.name)).map((s) => ({ type: 'library', name: s.name, version: s.version, licenses: [license] })),
      ...deps.map((d) => ({ type: 'library', name: d.name, version: d.version, licenses: ['declared-dependency'] })),
    ],
    dependencies: deps.map((d) => ({ ref: d.name, dependsOn: [] })),
  };
  return { licenses, noticesText: notices, sbom };
}

export function buildSegmentManifest({
  segment, topology, profile, lock, declaredSystems, carriedSystems, modules, layers, licenses, contentHash, summary,
}) {
  const lockSystems = new Map((lock.systems || []).map((s) => [s.name, s]));
  return {
    schema: SEGMENT_MANIFEST_SCHEMA,
    segment: { id: segment.id, kind: segment.kind },
    topology,
    profile,
    platformLock: { schema: lock.schema, digest: lockDigest(lock), platform: lock.platform, systems: lock.systems },
    declaredSystems: [...declaredSystems].sort().map((name) => ({ name, version: lockSystems.get(name)?.version ?? 'unknown' })),
    systems: [...carriedSystems].sort().map((name) => ({ name, version: lockSystems.get(name)?.version ?? 'unknown', lifecycle: lockSystems.get(name)?.lifecycle ?? 'unknown' })),
    modules: [...modules].sort((a, b) => a.path.localeCompare(b.path)),
    layers: [...layers].sort((a, b) => a.path.localeCompare(b.path)),
    licenses,
    summary,
    contentHash,
  };
}

export function buildArtifactManifest({
  profile, topology, entry, lock, declaredSystems, carriedSystems, segments, licenses, noticesSha, sbomSha, files, bytes, artifactFingerprint,
}) {
  const lockSystems = new Map((lock.systems || []).map((s) => [s.name, s]));
  return {
    schema: ARTIFACT_MANIFEST_SCHEMA,
    profile,
    topology,
    entry,
    platformLock: { schema: lock.schema, digest: lockDigest(lock), platform: lock.platform, systems: lock.systems },
    declaredSystems: [...declaredSystems].sort().map((name) => ({ name, version: lockSystems.get(name)?.version ?? 'unknown' })),
    systems: [...carriedSystems].sort().map((name) => ({ name, version: lockSystems.get(name)?.version ?? 'unknown', lifecycle: lockSystems.get(name)?.lifecycle ?? 'unknown' })),
    segments,
    licenses,
    notices: { file: 'NOTICES.txt', sha256: noticesSha },
    sbom: { file: 'sbom.json', sha256: sbomSha },
    summary: { segments: segments.length, systems: carriedSystems.length, files, bytes },
    artifactFingerprint,
  };
}
