#!/usr/bin/env node
// live-docs：把各业务项目的接口契约（docs/contracts/*.openapi.json）投影成项目内的参考型活文档。
//   node build.mjs          重建 projects/<id>/docs/generated/接口参考.md 与 数据字典.md
//   node build.mjs --check  只比对：缺失/过期即退出 1
// 口径：活文档地图（J_governance/J02_docs/活文档地图.md）业务项目行；
//   契约是唯一源，参考文档是生成物（Docs-as-Code / contract-first），不手改。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../..'); // 仓库根（skeleton 的上一级）
const projectsRoot = path.join(repoRoot, 'projects');
const check = process.argv.includes('--check');
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

export const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();

export function collectOperations(doc) {
  const ops = [];
  for (const [route, item] of Object.entries(doc.paths || {})) {
    for (const method of HTTP_METHODS) {
      const op = item?.[method];
      if (!op) continue;
      const schema = op.requestBody?.content?.['application/json']?.schema || {};
      ops.push({
        route,
        method: method.toUpperCase(),
        action: op['x-kaiwu-action'] || '',
        require: Array.isArray(op['x-kaiwu-require']) ? op['x-kaiwu-require'] : [],
        summary: op.summary || '',
        required: Array.isArray(schema.required) ? schema.required : [],
        properties: schema.properties || {},
      });
    }
  }
  return ops.sort((a, b) => a.action.localeCompare(b.action));
}

export function renderApiReference(projectId, title, ops, sourceNote) {
  const rows = ops.map((op) => {
    const props = Object.entries(op.properties);
    const input = props.length
      ? props.map(([k, v]) => `${cell(k)}${op.required.includes(k) ? '*' : ''}(${cell(v?.type || 'any')})`).join('、')
      : '—';
    const perm = op.require.length ? op.require.join(' · ') : '—';
    return `| \`${cell(op.action)}\` | ${op.method} \`${cell(op.route)}\` | ${cell(perm)} | ${input} | ${cell(op.summary) || '—'} |`;
  });
  return [
    `<!-- 自动生成：live-docs 生成器产出，勿手改；源＝${sourceNote}；重跑 node skeleton/I_delivery/I01_build/generators/live-docs/build.mjs -->`,
    '',
    `# ${cell(title)} · 接口参考（${cell(projectId)}）`,
    '',
    '统一入口 `/api/<项目>/<动作>`。成功信封 `{ "ok": true, "data": … }`；失败信封 `{ "ok": false, "error": { "code", "message", "fields?", "requestId?" } }`。入参带 `*` 为必填。',
    '',
    `共 ${ops.length} 个动作：`,
    '',
    '| 动作 | 方法与地址 | 权限（require） | 入参 | 说明 |',
    '|---|---|---|---|---|',
    ...(rows.length ? rows : ['| — | — | — | — | 契约未声明动作 |']),
    '',
  ].join('\n');
}

export function renderDataDictionary(projectId, title, schemas, sourceNote) {
  const names = Object.keys(schemas || {}).sort();
  const blocks = names.map((name) => {
    const s = schemas[name] || {};
    const req = new Set(Array.isArray(s.required) ? s.required : []);
    const rows = Object.entries(s.properties || {}).map(([field, def]) =>
      `| \`${cell(field)}\` | ${cell(def?.type || 'any')} | ${req.has(field) ? '是' : '否'} | ${cell(def?.description) || '—'} |`);
    return [
      `## ${cell(name)}`,
      '',
      '| 字段 | 类型 | 必填 | 说明 |',
      '|---|---|---|---|',
      ...(rows.length ? rows : ['| — | — | — | 无字段 |']),
      '',
    ].join('\n');
  });
  return [
    `<!-- 自动生成：live-docs 生成器产出，勿手改；源＝${sourceNote}；重跑 node skeleton/I_delivery/I01_build/generators/live-docs/build.mjs -->`,
    '',
    `# ${cell(title)} · 数据字典（${cell(projectId)}）`,
    '',
    ...(blocks.length ? blocks : ['契约未声明 components.schemas。', '']),
  ].join('\n');
}

function listProjectsWithDocs() {
  if (!fs.existsSync(projectsRoot)) return [];
  return fs.readdirSync(projectsRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(projectsRoot, e.name, 'docs', 'contracts')))
    .map((e) => e.name)
    .sort();
}

export function buildProject(projectId) {
  const dir = path.join(projectsRoot, projectId);
  const contractsDir = path.join(dir, 'docs', 'contracts');
  const files = fs.readdirSync(contractsDir).filter((n) => n.endsWith('.openapi.json')).sort();
  if (!files.length) return null;
  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')); } catch { manifest = {}; }
  const title = manifest.title || projectId;
  const ops = [];
  let schemas = {};
  for (const f of files) {
    const doc = JSON.parse(fs.readFileSync(path.join(contractsDir, f), 'utf8'));
    if (!String(doc.openapi || '').startsWith('3.')) throw new Error(`${projectId}/docs/contracts/${f} 不是 OpenAPI 3.x 文档`);
    ops.push(...collectOperations(doc));
    schemas = { ...schemas, ...(doc.components?.schemas || {}) };
  }
  const dup = ops.map((o) => o.action).filter((a, i, arr) => !a || arr.indexOf(a) !== i);
  if (dup.length) throw new Error(`${projectId} 契约动作缺失或重复：${[...new Set(dup)].join('、')}`);
  const sourceNote = `projects/${projectId}/docs/contracts/*.openapi.json`;
  return {
    api: renderApiReference(projectId, title, ops, sourceNote),
    dict: renderDataDictionary(projectId, title, schemas, sourceNote),
  };
}

function main() {
  const projects = listProjectsWithDocs();
  if (!projects.length) {
    console.log('live-docs：没有带 docs/contracts 的项目，跳过。');
    return;
  }
  const stale = [];
  let written = 0;
  for (const id of projects) {
    const out = buildProject(id);
    if (!out) continue;
    const genDir = path.join(projectsRoot, id, 'docs', 'generated');
    const targets = [['接口参考.md', out.api], ['数据字典.md', out.dict]];
    for (const [name, content] of targets) {
      const abs = path.join(genDir, name);
      const cur = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
      if (cur === content) continue;
      if (check) stale.push(`projects/${id}/docs/generated/${name}`);
      else { fs.mkdirSync(genDir, { recursive: true }); fs.writeFileSync(abs, content); written++; }
    }
  }
  if (check) {
    if (stale.length) { console.error(`✗ live-docs 过期或缺失：\n - ${stale.join('\n - ')}`); process.exit(1); }
    console.log(`live-docs 检查通过：${projects.length} 个项目的接口参考与数据字典与契约一致。`);
  } else {
    console.log(`live-docs 已生成：${projects.length} 个项目，写入 ${written} 份（其余已一致）。`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try { main(); } catch (e) { console.error(`✗ live-docs：${e.message}`); process.exit(2); }
}
