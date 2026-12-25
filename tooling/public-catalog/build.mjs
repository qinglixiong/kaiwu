#!/usr/bin/env node
// 阶段 1.1 静态公共发现面构建器（零依赖）：只消费显式注入的独立登记/核验输入，fail closed。
// 生产构建入口不得默认扫描或自动信任 fixture 目录；--preview-test-adapter 仅供受控测试与静态预览。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadSchema, validateSchemaDefinition, validate } from '../../platform/delivery/I01_build/tools/validate-schemas.mjs';
import { parseYamlSubset } from './yaml-subset.mjs';
import { evaluatePublication, projectPublicProjection, loadAuthorityLicense } from './publication-policy.mjs';
import { loadTestTrustInputs, TEST_FIXTURES_DIR } from './test-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
export const DEFAULT_FIXTURES = path.join(REPO, 'platform/delivery/I01_build/tools/fixtures/developer-platform');
export const DEFAULT_OUT = path.join(HERE, 'dist');
const SECRET_PATTERNS = [
  ['github-pat', /ghp_[A-Za-z0-9]{10,}/],
  ['github-fine-pat', /github_pat_[A-Za-z0-9_]{10,}/],
  ['aws-access-key', /AKIA[0-9A-Za-z]{10,}/],
  ['aliyun-access-key', /LTAI[0-9A-Za-z]{10,}/],
  ['rth-api-key', /RTH_API_KEY\s*=\s*[A-Za-z0-9_-]{6,}/],
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['private-canary', /CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH|CANARY_ENV_SECRET/],
];

export function scanSecrets(text) {
  const s = String(text);
  return SECRET_PATTERNS.filter(([, re]) => re.test(s)).map(([name]) => name);
}

function requireValid(instance, schemaName, label) {
  const schema = loadSchema(schemaName);
  const defs = validateSchemaDefinition(schema);
  if (defs.length) throw new Error(`${schemaName}.schema.json 自身非法：${defs.join('；')}`);
  const errors = validate(instance, schema, label);
  if (errors.length) throw new Error(`${label} 不符合 ${schemaName}.schema.json：\n- ${errors.join('\n- ')}`);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function listFiles(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort().map((f) => path.join(dir, f));
}

function assetPublicEntry(asset) {
  return {
    assetId: asset.assetId,
    name: asset.name,
    type: asset.type,
    version: asset.version,
    status: asset.status,
    summary: asset.summary,
    source: asset.source,
    license: asset.license,
    contractVersion: asset.contractVersion,
    delivery: asset.delivery,
    verification: asset.verification,
    upgrade: asset.upgrade,
    exit: asset.exit,
  };
}

function renderHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Kaiwu 公共发现目录 · 静态预览</title>
<style>
  body{font:14px/1.6 system-ui,sans-serif;margin:0;background:#f7f8fa;color:#1b2230}
  main{max-width:960px;margin:32px auto;padding:0 20px}
  h1{font-size:22px;margin:0 0 4px}
  .sub{color:#64748b;margin-bottom:20px}
  input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #d7dde6;border-radius:8px;margin-bottom:20px}
  h2{font-size:16px;margin:24px 0 10px}
  ul{list-style:none;padding:0;margin:0;display:grid;gap:8px}
  li{background:#fff;border:1px solid #e5e9f0;border-radius:8px;padding:10px 14px}
  .meta{color:#64748b;font-size:12px}
  a{color:#1456c8;text-decoration:none}
</style>
</head>
<body>
<main>
  <h1>Kaiwu 公共发现目录</h1>
  <p class="sub">静态构建产物预览 · 仅含服务端发布决策为 eligible 的项目与显式许可的能力资产</p>
  <input id="q" type="search" placeholder="按名称 / ID / 类型 / 许可证筛选…" />
  <h2>能力资产</h2><ul id="assets"></ul>
  <h2>公开项目</h2><ul id="projects"></ul>
</main>
<script>
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const fill=(id,items,make,empty)=>{
  const box=document.getElementById(id);box.replaceChildren();
  if(!items.length){box.append(el('li',empty,'meta'));return;}
  for(const item of items)box.append(make(item));
};
fetch('./catalog.json').then(r=>r.json()).then(data=>{
  const q=document.getElementById('q');
  const render=()=>{
    const k=q.value.trim().toLowerCase();
    const match=x=>!k||[x.name,x.assetId,x.type,x.projectId,x.license].filter(Boolean).join(' ').toLowerCase().includes(k);
    fill('assets',(data.assets||[]).filter(match),a=>{
      const li=el('li');
      li.append(el('strong',a.name),' ',el('span',[a.assetId,a.type,'v'+a.version,a.license.spdx].join(' · '),'meta'));
      li.append(el('div',a.summary));
      return li;
    },'无匹配资产');
    fill('projects',(data.projects||[]).filter(match),p=>{
      const li=el('li');
      li.append(el('strong',p.name),' ',el('span',[p.projectId,p.license,p.lastVerifiedAt].join(' · '),'meta'));
      const link=el('a',p.repositoryUrl);link.href=p.repositoryUrl;
      li.append(el('div')).append(link);
      return li;
    },'无匹配项目');
  };
  q.addEventListener('input',render);render();
});
</script>
</body>
</html>
`;
}

/** 集合级身份唯一性约束：重复/冲突输入一律拒绝整次构建，不按数组顺序取第一条 */
export function assertUniqueInputs({ declarations, registrations, verifications }) {
  const seenProjects = new Set();
  for (const d of declarations) {
    if (seenProjects.has(d.projectId)) throw new Error(`重复 ProjectDeclaration projectId：${d.projectId}（拒绝整次构建）`);
    seenProjects.add(d.projectId);
  }
  const regByProjectId = new Map();
  const repoToProjects = new Map();
  for (const r of registrations) {
    if (regByProjectId.has(r.projectId)) throw new Error(`重复 ProjectRegistration projectId：${r.projectId}（拒绝整次构建）`);
    regByProjectId.set(r.projectId, r);
    const bound = repoToProjects.get(r.repositoryId);
    if (bound && bound !== r.projectId) {
      throw new Error(`仓库身份 ${r.repositoryId} 同时绑定多个 projectId：${bound} 与 ${r.projectId}（拒绝整次构建）`);
    }
    repoToProjects.set(r.repositoryId, r.projectId);
  }
  /* 阶段 1.1.2：repositoryId 是稳定身份键；ownerId 是当前所有权事实，不得作为核验分片键 */
  const verByRepositoryId = new Map();
  for (const v of verifications) {
    const key = v.repositoryId;
    if (verByRepositoryId.has(key)) {
      throw new Error(`重复 RepositoryVerification identity（repositoryId=${key}，revision ${verByRepositoryId.get(key).verificationRevision} / ${v.verificationRevision}，拒绝整次构建）`);
    }
    verByRepositoryId.set(key, v);
  }
  const orphanDiagnostics = {
    registrations: registrations.filter((r) => !seenProjects.has(r.projectId)).map((r) => r.projectId),
    verifications: verifications.filter((v) => !repoToProjects.has(v.repositoryId))
      .map((v) => `${v.repositoryId}`),
  };
  return { regByProjectId, verByRepositoryId, orphanDiagnostics };
}

/** 同目录临时写入后原子替换；失败时清理临时文件，不留下部分更新产物 */
function atomicWriteFiles(outDir, files) {
  fs.mkdirSync(outDir, { recursive: true });
  const temps = [];
  try {
    const staged = [];
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(outDir, name);
      const temp = path.join(outDir, `.${name}.${process.pid}.${Date.now()}.tmp`);
      fs.writeFileSync(temp, content, 'utf8');
      temps.push(temp);
      staged.push([temp, target]);
    }
    for (const [temp, target] of staged) fs.renameSync(temp, target);
    temps.length = 0;
  } finally {
    for (const temp of temps) { try { fs.unlinkSync(temp); } catch { /* 已替换或不存在 */ } }
  }
}

/**
 * 显式输入构建；registrations / verifications 必须由调用方注入（生产适配器或显式测试适配器）。
 * 任一缺失 → fail closed，不自动扫描 fixture；许可策略默认绑定权威许可策略文件。
 */
export function buildPublicCatalog({
  fixturesDir = DEFAULT_FIXTURES,
  registrations = null,
  verifications = null,
  now = new Date().toISOString(),
  outDir = DEFAULT_OUT,
  write = true,
  allowedLicense = null,
} = {}) {
  if (!Array.isArray(registrations) || !Array.isArray(verifications)) {
    throw new Error('缺少独立登记/核验输入：生产构建入口不得默认扫描或自动信任 fixture 目录（fail closed）');
  }
  const authorityLicense = allowedLicense === null ? loadAuthorityLicense() : allowedLicense;
  const assets = listFiles(path.join(fixturesDir, 'assets'), '.yaml').map((f) => {
    const data = parseYamlSubset(fs.readFileSync(f, 'utf8'));
    requireValid(data, 'asset', path.basename(f));
    return data;
  });
  const declarations = listFiles(path.join(fixturesDir, 'projects'), '.json').map((f) => {
    const data = readJson(f);
    requireValid(data, 'kaiwu-project', path.basename(f));
    return data;
  });
  /* 阶段 1 既有资产消费一致性校验（非发布信任输入，保持原测试强度） */
  const locks = listFiles(path.join(fixturesDir, 'locks'), '.json').map((f) => {
    const data = readJson(f);
    requireValid(data, 'kaiwu-assets-lock', path.basename(f));
    return data;
  });
  const provenance = listFiles(path.join(fixturesDir, 'provenance'), '.json').map((f) => {
    const data = readJson(f);
    requireValid(data, 'provenance', path.basename(f));
    return data;
  });
  const assetById = new Map(assets.map((a) => [a.assetId, a]));
  for (const lock of locks) {
    for (const row of lock.assets) {
      const asset = assetById.get(row.assetId);
      if (!asset) throw new Error(`消费锁引用未知资产：${lock.projectId} → ${row.assetId}`);
      if (row.license !== asset.license.spdx || row.contractVersion !== asset.contractVersion) {
        throw new Error(`消费锁与资产权威许可/契约版本不一致：${row.assetId}`);
      }
    }
  }
  for (const prov of provenance) {
    const asset = assetById.get(prov.asset);
    if (!asset) throw new Error(`副本凭证引用未知资产：${prov.asset}`);
    if (prov.license !== asset.license.spdx || prov.contractVersion !== asset.contractVersion) {
      throw new Error(`副本凭证与资产权威许可/契约版本不一致：${prov.asset}`);
    }
  }
  registrations.forEach((r, i) => requireValid(r, 'project-registration', `registration[${i}]`));
  verifications.forEach((v, i) => requireValid(v, 'repository-verification', `verification[${i}]`));

  const { regByProjectId, verByRepositoryId, orphanDiagnostics } = assertUniqueInputs({ declarations, registrations, verifications });
  const decisions = [];
  const projections = [];
  for (const declaration of declarations) {
    const registration = regByProjectId.get(declaration.projectId) || null;
    const verification = registration
      ? (verByRepositoryId.get(registration.repositoryId) || null)
      : null;
    const decision = evaluatePublication({ declaration, registration, verification, now, allowedLicense: authorityLicense });
    decisions.push(decision);
    const projection = projectPublicProjection(declaration, verification, decision);
    if (projection) projections.push(projection);
  }

  const catalog = {
    schemaVersion: 'kaiwu.public-catalog/1',
    generatedBy: 'tooling/public-catalog/build.mjs',
    assets: assets.filter((a) => a.status === 'active').map(assetPublicEntry).sort((a, b) => a.assetId.localeCompare(b.assetId)),
    projects: projections.sort((a, b) => a.projectId.localeCompare(b.projectId)),
  };
  requireValid(catalog, 'catalog', 'dist/catalog.json');

  const searchIndex = {
    schemaVersion: 'kaiwu.public-search-index/1',
    assets: catalog.assets.map(({ assetId, name, type, version, summary }) => ({ assetId, name, type, version, summary })),
    projects: catalog.projects.map(({ projectId, name, repositoryUrl, license }) => ({ projectId, name, repositoryUrl, license })),
  };
  const html = renderHtml();
  const files = {
    'catalog.json': JSON.stringify(catalog, null, 2) + '\n',
    'search-index.json': JSON.stringify(searchIndex, null, 2) + '\n',
    'index.html': html,
  };
  for (const [name, text] of Object.entries(files)) {
    const hits = scanSecrets(text);
    if (hits.length) throw new Error(`公共产物 ${name} 命中敏感模式：${hits.join('、')}（拒绝发布）`);
  }
  const excluded = declarations.filter((d) => !projections.some((p) => p.projectId === d.projectId));
  const serialized = JSON.stringify(catalog);
  for (const d of excluded) {
    for (const token of [d.projectId, d.name, d.summary].filter(Boolean)) {
      if (serialized.includes(token) || html.includes(token)) throw new Error(`非 eligible 项目数据泄漏到公共产物：${d.projectId}`);
    }
  }
  let changed = [];
  if (write) {
    const pending = Object.entries(files).filter(([name, content]) => {
      const target = path.join(outDir, name);
      return !fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content;
    });
    changed = pending.map(([name]) => name);
    if (pending.length) atomicWriteFiles(outDir, Object.fromEntries(pending));
  }
  return {
    assets: catalog.assets.length,
    publicProjects: catalog.projects.length,
    excludedProjects: excluded.map((d) => d.projectId),
    orphanDiagnostics,
    authorityLicense,
    decisions,
    files: Object.keys(files),
    changed,
    catalog,
  };
}

export function main(argv = process.argv.slice(2)) {
  let fixturesDir = DEFAULT_FIXTURES;
  let outDir = DEFAULT_OUT;
  let check = false;
  let testAdapter = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--fixtures') fixturesDir = path.resolve(argv[++i]);
    else if (argv[i] === '--out') outDir = path.resolve(argv[++i]);
    else if (argv[i] === '--check') check = true;
    else if (argv[i] === '--preview-test-adapter') testAdapter = argv[i + 1] && !argv[i + 1].startsWith('--') ? path.resolve(argv[++i]) : TEST_FIXTURES_DIR;
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('用法：node build.mjs [--fixtures <声明目录>] [--out <dir>] [--check] [--preview-test-adapter <测试目录>]');
      return 0;
    } else throw new Error(`未知参数：${argv[i]}`);
  }
  if (!testAdapter) {
    throw new Error('缺少可信登记/核验输入：生产构建入口拒绝自动信任 fixture 目录（fail closed）；预览请显式传 --preview-test-adapter');
  }
  const input = loadTestTrustInputs({ fixturesDir: testAdapter });
  console.log('[fixture-only] 已显式注入测试适配器，仅用于测试/预览，不构成生产信任来源');
  const result = buildPublicCatalog({ fixturesDir, outDir, write: !check, ...input });
  if (check) {
    const existing = path.join(outDir, 'catalog.json');
    const expected = JSON.stringify(result.catalog, null, 2) + '\n';
    if (fs.existsSync(existing) && fs.readFileSync(existing, 'utf8') !== expected) {
      throw new Error('公共目录产物与权威输入不一致（需重建）');
    }
    console.log(`公共目录校验通过：${result.assets} 条资产 / ${result.publicProjects} 个 eligible 项目；排除 ${result.excludedProjects.length} 个项目；产物${fs.existsSync(existing) ? '一致' : '未生成（干净检出仅校验投影不变量）'}且敏感模式零命中`);
    return 0;
  }
  console.log(`公共目录构建完成：${result.assets} 条资产 / ${result.publicProjects} 个 eligible 项目；排除 ${result.excludedProjects.join('、') || '无'}`);
  console.log(`产物：${result.files.map((f) => path.join(outDir, f)).join('、')}（更新 ${result.changed.length} 个）`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { process.exitCode = main(); }
  catch (e) { console.error(`✗ 公共目录构建失败：${e.message}`); process.exitCode = 1; }
}
