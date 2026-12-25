#!/usr/bin/env node
// 静态公共发现面最小构建器（零依赖）：由权威 asset.yaml / kaiwu.project.json 投影 catalog.json + 静态预览。
// 只发布 allowlist 字段：Private 项目、环境信息、任何凭据或 canary 均不得进入产物；发布失败不阻断产品构建。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadSchema, validateSchemaDefinition, validate } from '../../platform/delivery/I01_build/tools/validate-schemas.mjs';
import { parseYamlSubset } from './yaml-subset.mjs';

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

/** 公共目录准入：真实 Public + 显式 opt-in + 公开元数据齐全；私有项目不默认公开 */
export function isPublicEligible(project) {
  const p = project.publication || {};
  return p.visibility === 'public' && p.optIn === true && p.verifiedPublic === true
    && typeof p.verifiedAt === 'string' && Boolean(project.license) && Boolean(project.maintenanceStatus)
    && project.repository?.visibility === 'public';
}

/** allowlist 投影：仅输出基线 §3.1 允许的最小公开元数据 */
export function projectPublicEntry(project) {
  return {
    projectId: project.projectId,
    name: project.name,
    platform: project.platform.baseline,
    repository: {
      provider: project.repository.provider,
      owner: project.repository.owner,
      name: project.repository.name,
      url: `https://github.com/${project.repository.owner}/${project.repository.name}`,
    },
    license: project.license,
    maintenanceStatus: project.maintenanceStatus,
    lastVerifiedAt: project.publication.verifiedAt,
  };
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
  <p class="sub">静态构建产物预览 · 仅含 Public opt-in 项目与显式许可的能力资产（不使用运行时抓取）</p>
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
      li.append(el('strong',p.name),' ',el('span',[p.projectId,p.license,p.maintenanceStatus].join(' · '),'meta'));
      const link=el('a',p.repository.url);link.href=p.repository.url;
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

export function buildPublicCatalog({ fixturesDir = DEFAULT_FIXTURES, outDir = DEFAULT_OUT, write = true } = {}) {
  const assets = listFiles(path.join(fixturesDir, 'assets'), '.yaml').map((f) => {
    const data = parseYamlSubset(fs.readFileSync(f, 'utf8'));
    requireValid(data, 'asset', path.basename(f));
    return data;
  });
  const projects = listFiles(path.join(fixturesDir, 'projects'), '.json').map((f) => {
    const data = readJson(f);
    requireValid(data, 'kaiwu-project', path.basename(f));
    return data;
  });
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

  const assetIds = new Set(assets.map((a) => a.assetId));
  for (const lock of locks) {
    for (const row of lock.assets) {
      if (!assetIds.has(row.assetId)) throw new Error(`消费锁引用未知资产：${lock.projectId} → ${row.assetId}`);
      const asset = assets.find((a) => a.assetId === row.assetId);
      if (row.license !== asset.license.spdx || row.contractVersion !== asset.contractVersion) {
        throw new Error(`消费锁与资产权威许可/契约版本不一致：${row.assetId}`);
      }
    }
  }
  for (const prov of provenance) {
    const asset = assets.find((a) => a.assetId === prov.asset);
    if (!asset) throw new Error(`副本凭证引用未知资产：${prov.asset}`);
    if (prov.license !== asset.license.spdx || prov.contractVersion !== asset.contractVersion) {
      throw new Error(`副本凭证与资产权威许可/契约版本不一致：${prov.asset}`);
    }
  }

  const catalog = {
    schemaVersion: 'kaiwu.public-catalog/1',
    generatedBy: 'tooling/public-catalog/build.mjs',
    assets: assets.filter((a) => a.status === 'active').map(assetPublicEntry).sort((a, b) => a.assetId.localeCompare(b.assetId)),
    projects: projects.filter(isPublicEligible).map(projectPublicEntry).sort((a, b) => a.projectId.localeCompare(b.projectId)),
  };
  requireValid(catalog, 'catalog', 'dist/catalog.json');

  const searchIndex = {
    schemaVersion: 'kaiwu.public-search-index/1',
    assets: catalog.assets.map(({ assetId, name, type, version, summary }) => ({ assetId, name, type, version, summary })),
    projects: catalog.projects.map(({ projectId, name, repository, license }) => ({ projectId, name, url: repository.url, license })),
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
  const privateIds = projects.filter((p) => !isPublicEligible(p)).map((p) => p.projectId);
  const serialized = JSON.stringify(catalog);
  for (const id of privateIds) {
    if (serialized.includes(id) || html.includes(id)) throw new Error(`私有项目泄漏到公共产物：${id}`);
  }
  let changed = [];
  if (write) {
    fs.mkdirSync(outDir, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(outDir, name);
      if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) {
        fs.writeFileSync(target, content, 'utf8');
        changed.push(name);
      }
    }
  }
  return {
    assets: catalog.assets.length,
    publicProjects: catalog.projects.length,
    excludedProjects: privateIds,
    locks: locks.length,
    provenance: provenance.length,
    files: Object.keys(files),
    changed,
    catalog,
  };
}

export function main(argv = process.argv.slice(2)) {
  let fixturesDir = DEFAULT_FIXTURES;
  let outDir = DEFAULT_OUT;
  let check = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--fixtures') fixturesDir = path.resolve(argv[++i]);
    else if (argv[i] === '--out') outDir = path.resolve(argv[++i]);
    else if (argv[i] === '--check') check = true;
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('用法：node build.mjs [--fixtures <dir>] [--out <dir>] [--check]');
      return 0;
    } else throw new Error(`未知参数：${argv[i]}`);
  }
  if (check) {
    const result = buildPublicCatalog({ fixturesDir, outDir, write: false });
    const existing = path.join(outDir, 'catalog.json');
    const expected = JSON.stringify(result.catalog, null, 2) + '\n';
    if (fs.existsSync(existing) && fs.readFileSync(existing, 'utf8') !== expected) {
      throw new Error('公共目录产物与权威 fixtures 不一致（需重建）');
    }
    console.log(`公共目录校验通过：${result.assets} 条资产 / ${result.publicProjects} 个 Public opt-in 项目；排除 ${result.excludedProjects.length} 个私有项目；产物${fs.existsSync(existing) ? '一致' : '未生成（干净检出只校验投影不变量）'}且敏感模式零命中`);
    return 0;
  }
  const result = buildPublicCatalog({ fixturesDir, outDir, write: true });
  console.log(`公共目录构建完成：${result.assets} 条资产 / ${result.publicProjects} 个 Public opt-in 项目；排除 ${result.excludedProjects.join('、') || '无'}`);
  console.log(`产物：${result.files.map((f) => path.join(outDir, f)).join('、')}（更新 ${result.changed.length} 个）`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { process.exitCode = main(); }
  catch (e) { console.error(`✗ 公共目录构建失败：${e.message}`); process.exitCode = 1; }
}
