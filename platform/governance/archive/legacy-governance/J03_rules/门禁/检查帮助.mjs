#!/usr/bin/env node
/**
 * 门禁：帮助一致性检查（规则 R-HELP-01）
 * 用法：node governance/J03_rules/门禁/检查帮助.mjs [--strict] [--report]
 *   默认报告模式：只打印报告与违规计数，退出码 0（便于先接入统一入口、不阻断存量）；
 *   --strict：存在违规时退出码 1（以后转阻断）；--report 显式报告模式（等同默认）。
 *
 * 检查项：
 *   R-HELP-01a  projects/<项目>/shared/data/help-topics.json 中所有仓库路径 token 必须真实存在。
 *               规则明确：只认「仓库根路径段前缀」（当前正本 projects/、platform/，
 *               以及旧 headless-shell 迁移前缀 foundation/、shared/、tests/、assets/、modules/、kernel/、
 *               frontends/、backends/、deploys/、tools/、docs/、output/、apps/、verify/、pages/、ui/、
 *               entry/、shell/、remote/、kv/、domain/）；按仓库根解析存在性。
 *               跳过：占位符/通配（< > { } * … $ # ?）、URL、日期、版本号；以 / 开头的绝对路由不算仓库路径。
 *   R-HELP-01b  help 页面 page.json（projects/<项目>/modules/business/help/pages/<scope>/page.json）
 *               children 的 id 集合与该 scope 的 topics.atomId 集合双向一致（scope 名即 page 目录名；
 *               无对应 scope 的目录如 legacy 不参与）。
 *   R-HELP-01c  projects/<项目>/shared/ui/help-view.mjs 源码不得出现 yyyy/mm/dd 硬编码日期；
 *               渲染必须引用数据字段 updatedAt（经 t() 投影），日期只允许来自 help-topics.json。
 *   R-HELP-01d  每个 topic 必须有非空 title / intro / docs（数据完整性；不强制改 topics[0] 回退逻辑）。
 *
 * 形态分轨（准入定义.json 派生）：旧形态（project.json）保留以上全部断言；新形态（package.json +
 *   frontend/backend/contracts，无 project.json）帮助正文内化到 data/seed.json#help（准入定义.json 的
 *   data 分区），改查 scope/topic 数据完整性、updatedAt ISO 日期、atomId 唯一与前端渲染无硬编码日期；
 *   依赖 shared/ui/help-view.mjs、modules/business/help/pages 与历史叙述路径的旧断言登记退役，理由与
 *   退役条件见 ADR-0063。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { projectForm, projectDirs, loadAdmissionDef } from './lib/项目形态.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../../../..');
const defaultRepoRoot = path.dirname(skeletonRoot);

/* 仓库根路径段前缀：当前正本 + 旧 headless-shell 迁移前缀（迁移前缀在本仓必须改写或去路径化） */
const PATH_PREFIXES = [
  'projects', 'skeleton', 'AGENTS', 'example',
  'foundation', 'shared', 'tests', 'assets', 'modules', 'kernel',
  'frontends', 'backends', 'deploys', 'tools', 'docs', 'output', 'apps', 'verify',
  'pages', 'ui', 'entry', 'shell', 'remote', 'kv', 'domain',
];
const PREFIX_RE = new RegExp(`(?<![\\w./-])(?:\\./)?(?:${PATH_PREFIXES.join('|')})(?:/[A-Za-z0-9_.\\-]+)+\\/?`, 'g');
const PLACEHOLDER_RE = /[<>{}$#?*…]|\.\.\./;
const DATE_RE = /^\d{4}\/\d{1,2}\/\d{1,2}$/;
const HARDCODED_DATE_RE = /\d{4}\/\d{1,2}\/\d{1,2}/;

/**
 * 从一段帮助文案里抽取仓库路径 token（段锚定，避免 design-assets 里的 assets 这类子串误匹配）。
 * @returns {string[]} 去重后的 token 列表（保留原始大小写与结尾斜杠）
 */
export function findRepoPathTokens(text) {
  if (typeof text !== 'string') return [];
  const out = new Set();
  for (const m of text.matchAll(PREFIX_RE)) {
    let tok = m[0].replace(/^\.\//, '');
    if (PLACEHOLDER_RE.test(tok)) continue;
    if (DATE_RE.test(tok)) continue;
    if (/^https?:\/\//.test(tok)) continue;
    /* 占位符前缀（如 tokens/<name>、page-template-<name>）：匹配段后紧跟 < * { 等，跳过 */
    const after = text[m.index + m[0].length] || '';
    if (/[<*{}$#?]/.test(after)) continue;
    out.add(tok);
  }
  return [...out];
}

function walkStrings(value, visit) {
  if (typeof value === 'string') visit(value);
  else if (Array.isArray(value)) value.forEach((v) => walkStrings(v, visit));
  else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) walkStrings(v, visit);
  }
}

function listHelpTopicFiles(repoRoot) {
  const projectsDir = path.join(repoRoot, 'projects');
  if (!fs.existsSync(projectsDir)) return [];
  const files = [];
  for (const id of fs.readdirSync(projectsDir, { withFileTypes: true })) {
    if (!id.isDirectory()) continue;
    const f = path.join(projectsDir, id.name, 'shared', 'data', 'help-topics.json');
    if (fs.existsSync(f)) files.push({ projectId: id.name, file: f });
  }
  return files;
}

function checkHelpTopicsFile(repoRoot, { projectId, file }, errors, counts) {
  const rel = path.relative(repoRoot, file);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${rel} → JSON 解析失败：${e.message}`);
    return;
  }
  const scopes = Array.isArray(data) ? data : [];

  for (const scope of scopes) {
    const scopeName = String(scope?.scope ?? '');
    if (!scopeName) {
      errors.push(`${rel} → 存在缺少 scope 字段的作用域对象`);
      continue;
    }
    const topics = Array.isArray(scope.topics) ? scope.topics : [];
    counts.scopes += 1;
    counts.topics += topics.length;

    /* R-HELP-01a：路径 token 存在性（按 token 聚合，附首个出现位置） */
    const missing = new Map();
    walkStrings(scope, (text) => {
      for (const tok of findRepoPathTokens(text)) {
        const abs = path.join(repoRoot, tok);
        if (fs.existsSync(abs)) continue;
        if (!missing.has(tok)) missing.set(tok, `${scopeName}`);
      }
    });
    for (const [tok, where] of missing) {
      counts.missingPaths++;
      errors.push(`${rel} [${where}] → 仓库路径不存在：${tok}`);
    }

    /* R-HELP-01d：topic 数据完整性 */
    for (const topic of topics) {
      const atomId = String(topic?.atomId ?? '<缺 atomId>');
      if (!String(topic?.title ?? '').trim()) errors.push(`${rel} [${scopeName}/${atomId}] → 缺少非空 title`);
      if (!String(topic?.intro ?? '').trim()) errors.push(`${rel} [${scopeName}/${atomId}] → 缺少非空 intro`);
      if (!Array.isArray(topic?.docs) || topic.docs.length === 0) {
        errors.push(`${rel} [${scopeName}/${atomId}] → docs 必须是非空数组`);
      }
    }

    /* R-HELP-01b：page.json children ↔ topics atomId 双向一致 */
    const pageJson = path.join(repoRoot, 'projects', projectId, 'modules', 'business', 'help', 'pages', scopeName, 'page.json');
    if (!fs.existsSync(pageJson)) {
      errors.push(`${rel} [${scopeName}] → 缺少帮助页面配置：${path.relative(repoRoot, pageJson)}`);
      continue;
    }
    let page;
    try {
      page = JSON.parse(fs.readFileSync(pageJson, 'utf8'));
    } catch (e) {
      errors.push(`${path.relative(repoRoot, pageJson)} → JSON 解析失败：${e.message}`);
      continue;
    }
    const pageIds = new Set((Array.isArray(page.children) ? page.children : []).map((c) => String(c?.id ?? '')).filter(Boolean));
    const topicIds = new Set(topics.map((t) => String(t?.atomId ?? '')).filter(Boolean));
    for (const id of topicIds) {
      if (!pageIds.has(id)) errors.push(`${path.relative(repoRoot, pageJson)} → children 缺少 topic：${id}（scope=${scopeName}）`);
    }
    for (const id of pageIds) {
      if (!topicIds.has(id)) errors.push(`${path.relative(repoRoot, pageJson)} → children 多出无对应 topic 的 id：${id}（scope=${scopeName}）`);
    }
  }

  /* R-HELP-01c：help-view.mjs 无硬编码日期，且渲染引用 updatedAt 数据字段 */
  const viewFile = path.join(repoRoot, 'projects', projectId, 'shared', 'ui', 'help-view.mjs');
  if (fs.existsSync(viewFile)) {
    const src = fs.readFileSync(viewFile, 'utf8');
    if (HARDCODED_DATE_RE.test(src)) {
      errors.push(`${path.relative(repoRoot, viewFile)} → 源码出现硬编码日期（yyyy/mm/dd），日期必须来自 help-topics.json 的 updatedAt`);
    }
    if (!/updatedAt/.test(src) || !/t\([^)]*updatedAt/.test(src)) {
      errors.push(`${path.relative(repoRoot, viewFile)} → 渲染必须经 t() 投影引用数据字段 updatedAt`);
    }
  } else {
    errors.push(`${rel} → 缺少帮助视图：${path.relative(repoRoot, viewFile)}`);
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function walkFrontendSource(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['dist', 'node_modules', 'tests', 'data'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFrontendSource(p, out);
    else if (/\.(ts|mjs|js|tsx|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

/** 新形态：帮助数据内化在 data/seed.json#help（准入定义.json data 分区），保留数据完整性与渲染日期断言。 */
function checkNewFormHelp(repoRoot, dir, def, errors, counts) {
  const id = path.basename(dir);
  const seedFile = path.join(dir, `${def.project.topLevelDirs.dataDirs[0]}/seed.json`);
  if (!fs.existsSync(seedFile)) return false;
  let data;
  try { data = JSON.parse(fs.readFileSync(seedFile, 'utf8')); }
  catch (e) { errors.push(`${path.relative(repoRoot, seedFile)} → JSON 解析失败：${e.message}`); return true; }
  const scopes = Array.isArray(data?.help) ? data.help : [];
  if (!scopes.length) return false;
  const relSeed = path.relative(repoRoot, seedFile);
  for (const scope of scopes) {
    const scopeName = String(scope?.scope ?? '');
    if (!scopeName) { errors.push(`${relSeed} → 存在缺少 scope 字段的作用域对象`); continue; }
    counts.scopes += 1;
    const topics = Array.isArray(scope.topics) ? scope.topics : [];
    counts.topics += topics.length;
    if (!String(scope.title ?? '').trim()) errors.push(`${relSeed} [${scopeName}] → 缺少非空 title`);
    if (!ISO_DATE_RE.test(String(scope.updatedAt ?? ''))) errors.push(`${relSeed} [${scopeName}] → updatedAt 须为 ISO 日期`);
    if (!topics.length) errors.push(`${relSeed} [${scopeName}] → topics 必须是非空数组`);
    const atomIds = new Set();
    for (const topic of topics) {
      const atomId = String(topic?.atomId ?? '<缺 atomId>');
      if (atomIds.has(atomId)) errors.push(`${relSeed} [${scopeName}/${atomId}] → atomId 重复`);
      atomIds.add(atomId);
      if (!String(topic?.title ?? '').trim()) errors.push(`${relSeed} [${scopeName}/${atomId}] → 缺少非空 title`);
      if (!String(topic?.intro ?? '').trim()) errors.push(`${relSeed} [${scopeName}/${atomId}] → 缺少非空 intro`);
      if (!Array.isArray(topic?.docs) || topic.docs.length === 0) {
        errors.push(`${relSeed} [${scopeName}/${atomId}] → docs 必须是非空数组`);
      }
    }
  }
  const viewFiles = walkFrontendSource(path.join(dir, 'frontend'));
  const helpView = viewFiles.find((f) => /data\.help\b/.test(fs.readFileSync(f, 'utf8')));
  if (!helpView) errors.push(`${relSeed} → 缺少帮助视图渲染（frontend/ 源码中未找到 data.help 引用）`);
  else if (HARDCODED_DATE_RE.test(fs.readFileSync(helpView, 'utf8'))) {
    errors.push(`${path.relative(repoRoot, helpView)} → 源码出现硬编码日期（yyyy/mm/dd），日期必须来自 help 数据 updatedAt`);
  }
  return true;
}

/** 执行全部帮助一致性检查（形态分轨：旧形态原断言不降级，新形态按 准入定义.json 派生判定）。 */
export function checkHelp(repoRoot = defaultRepoRoot) {
  const errors = [];
  const counts = { missingPaths: 0, topics: 0, scopes: 0 };
  const retiredNotes = [];
  const def = loadAdmissionDef();
  let carrierCount = 0;
  for (const dir of projectDirs(repoRoot)) {
    const id = path.basename(dir);
    if (projectForm(dir, def) === 'new') {
      if (checkNewFormHelp(repoRoot, dir, def, errors, counts)) {
        carrierCount += 1;
        retiredNotes.push(`projects/${id}：帮助正文内化在 data/seed.json#help，shared/ui/help-view.mjs 与 modules/business/help/pages 旧断言及历史叙述路径 token 校验按形态过渡退役（见 ADR-0063；数据完整性、updatedAt、atomId 唯一与无硬编码日期断言已同步改写）。`);
      }
      continue;
    }
    const file = path.join(dir, 'shared/data/help-topics.json');
    if (!fs.existsSync(file)) continue;
    carrierCount += 1;
    checkHelpTopicsFile(repoRoot, { projectId: id, file }, errors, counts);
  }
  if (carrierCount === 0) errors.push('未找到任何帮助数据（旧形态 projects/*/shared/data/help-topics.json 或新形态 projects/*/data/seed.json#help，至少 cockpit 必须存在）');
  return { errors, counts, retiredNotes };
}

function main() {
  const args = process.argv.slice(2);
  /* 默认即报告模式（exit 0）；--report 显式声明报告模式并压过 --strict；--strict 才在违规时 exit 1 */
  const report = args.includes('--report');
  const strict = args.includes('--strict') && !report;
  const { errors, counts, retiredNotes } = checkHelp(defaultRepoRoot);
  for (const note of retiredNotes ?? []) console.log(`  · ${note}`);

  if (errors.length) {
    console.log(`✗ 帮助一致性检查 未通过（${errors.length} 项；缺失路径 token ${counts.missingPaths} 个）：`);
    for (const e of errors) console.log(` - ${e}`);
  } else {
    console.log('✓ 帮助一致性检查通过：旧形态路径/page.json↔atomId/t() 投影断言与新形态 data/seed.json#help 数据完整性/updatedAt/无硬编码日期断言均合规。');
  }
  if (strict && errors.length) process.exit(1);
  process.exit(0);
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) main();
