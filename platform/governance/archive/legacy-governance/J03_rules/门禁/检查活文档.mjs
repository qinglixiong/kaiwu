#!/usr/bin/env node
// 门禁 R-DOC-08：活文档落地（业务项目 docs/ 骨架、契约 ↔ 动作一致、生成物一致）
// 口径：governance/J02_docs/活文档地图.md（承载 id：live-docs.map）
// 规则：带 docs/ 的项目必须有 一页纸、需求清单、接口契约；契约声明的动作与权限必须与 server.mjs 一致；
//       docs/generated 下两份参考文档必须由 live-docs 生成器产出且与契约一致。
// 用法：node governance/J03_rules/门禁/检查活文档.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(skeletonRoot, '..');
const projectsRoot = path.join(repoRoot, 'projects');
const generator = path.join(skeletonRoot, 'delivery/I01_build/generators/live-docs/build.mjs');
const errors = [];
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function contractOps(projectId, file) {
  const rel = path.relative(repoRoot, file);
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { errors.push(`${rel} 不是合法 JSON：${e.message}`); return []; }
  if (!String(doc.openapi || '').startsWith('3.')) { errors.push(`${rel} 缺 openapi 3.x 版本声明`); return []; }
  const ops = [];
  for (const [route, item] of Object.entries(doc.paths || {})) {
    for (const method of METHODS) {
      const op = item?.[method];
      if (!op) continue;
      const action = String(op['x-kaiwu-action'] || '');
      const need = op['x-kaiwu-require'];
      if (!action) { errors.push(`${rel} ${method.toUpperCase()} ${route} 缺 x-kaiwu-action`); continue; }
      if (route !== `/api/${projectId}/${action}`) errors.push(`${rel} 路由 ${route} 应为 /api/${projectId}/${action}`);
      if (!Array.isArray(need) || !need.length) errors.push(`${rel} 动作 ${action} 缺 x-kaiwu-require 数组`);
      ops.push({ action, require: Array.isArray(need) ? need : [] });
    }
  }
  if (!ops.length) errors.push(`${rel} 没有声明任何动作`);
  return ops;
}

async function codeActions(projectId) {
  const serverPath = path.join(projectsRoot, projectId, 'server.mjs');
  try {
    const mod = await import(pathToFileURL(serverPath).href);
    const actions = mod.default?.actions || {};
    const map = new Map();
    for (const [key, def] of Object.entries(actions)) {
      map.set(key, Array.isArray(def?.require) ? def.require : (def?.self === true ? ['self'] : []));
    }
    return map;
  } catch (e) {
    errors.push(`projects/${projectId}/server.mjs 读取动作失败：${e.message}`);
    return new Map();
  }
}

function checkDocsSkeleton(projectId, docsDir) {
  const tag = `projects/${projectId}/docs`;
  if (!fs.existsSync(path.join(docsDir, '一页纸.md'))) errors.push(`${tag}/一页纸.md 缺失（第 1 轮立项产物）`);
  const reqFile = path.join(docsDir, '需求清单.md');
  if (!fs.existsSync(reqFile)) errors.push(`${tag}/需求清单.md 缺失（第 1 轮立项产物）`);
  else if (!/^\|\s*R-\d+\s*\|/m.test(fs.readFileSync(reqFile, 'utf8'))) errors.push(`${tag}/需求清单.md 没有任何 R-编号条目`);
  const contractsDir = path.join(docsDir, 'contracts');
  if (!fs.existsSync(contractsDir)) { errors.push(`${tag}/contracts/ 缺失（接口契约，规格先行）`); return; }
  const files = fs.readdirSync(contractsDir).filter((n) => n.endsWith('.openapi.json'));
  if (!files.length) errors.push(`${tag}/contracts/ 下没有 *.openapi.json 契约`);
}

async function checkProject(projectId, docsDir) {
  checkDocsSkeleton(projectId, docsDir);
  const contractsDir = path.join(docsDir, 'contracts');
  if (!fs.existsSync(contractsDir)) return;
  const files = fs.readdirSync(contractsDir).filter((n) => n.endsWith('.openapi.json')).sort();
  const declared = new Map();
  for (const f of files) {
    for (const op of contractOps(projectId, path.join(contractsDir, f))) {
      if (declared.has(op.action)) errors.push(`projects/${projectId} 契约动作重复：${op.action}`);
      declared.set(op.action, op.require);
    }
  }
  const coded = await codeActions(projectId);
  for (const [action, need] of coded) {
    if (!declared.has(action)) errors.push(`projects/${projectId} 动作 ${action} 未写进契约（server.mjs 有、contracts 无）`);
    else if (declared.get(action).join(',') !== need.join(',')) {
      errors.push(`projects/${projectId} 动作 ${action} 权限不一致：契约 [${declared.get(action).join(', ')}] vs 代码 [${need.join(', ')}]`);
    }
  }
  for (const action of declared.keys()) {
    if (!coded.has(action)) errors.push(`projects/${projectId} 契约动作 ${action} 在 server.mjs 中不存在`);
  }
}

async function main() {
  if (!fs.existsSync(projectsRoot)) { console.error('✗ 活文档检查：缺 projects/ 目录'); process.exit(1); }
  const ids = fs.readdirSync(projectsRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(projectsRoot, e.name, 'docs')))
    .map((e) => e.name).sort();
  for (const id of ids) await checkProject(id, path.join(projectsRoot, id, 'docs'));
  const r = spawnSync(process.execPath, [generator, '--check'], { cwd: skeletonRoot, encoding: 'utf8' });
  if (r.status !== 0) errors.push(`live-docs 生成物不一致：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
  if (errors.length) {
    console.error(`✗ 活文档落地检查未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`活文档落地检查通过：${ids.length} 个带 docs/ 的项目骨架齐、契约与动作一致、生成物与契约一致。`);
}

main().catch((e) => { console.error(`✗ 活文档检查异常：${e.message}`); process.exit(2); });
