#!/usr/bin/env node
/**
 * 门禁：帮助一致性检查（规则 R-HELP-01）
 * 用法：node J_governance/J03_rules/门禁/检查帮助.mjs [--strict] [--report]
 *   默认报告模式：只打印报告与违规计数，退出码 0（便于先接入统一入口、不阻断存量）；
 *   --strict：存在违规时退出码 1（以后转阻断）；--report 显式报告模式（等同默认）。
 *
 * 检查项：
 *   R-HELP-01a  projects/<项目>/shared/data/help-topics.json 中所有仓库路径 token 必须真实存在。
 *               规则明确：只认「仓库根路径段前缀」（当前正本 projects/、skeleton/、AGENTS/、example/，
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
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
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

/**
 * 执行全部帮助一致性检查。
 * @param {string} repoRoot 仓库根（含 projects/ 与 skeleton/）
 * @returns {{ errors: string[], counts: { missingPaths: number, topics: number, scopes: number } }}
 */
export function checkHelp(repoRoot = defaultRepoRoot) {
  const errors = [];
  const counts = { missingPaths: 0, topics: 0, scopes: 0 };
  const files = listHelpTopicFiles(repoRoot);
  for (const item of files) {
    checkHelpTopicsFile(repoRoot, item, errors, counts);
  }
  if (files.length === 0) errors.push('未找到任何 projects/*/shared/data/help-topics.json（至少 cockpit 必须存在）');
  return { errors, counts };
}

function main() {
  const args = process.argv.slice(2);
  /* 默认即报告模式（exit 0）；--report 显式声明报告模式并压过 --strict；--strict 才在违规时 exit 1 */
  const report = args.includes('--report');
  const strict = args.includes('--strict') && !report;
  const { errors, counts } = checkHelp(defaultRepoRoot);

  if (errors.length) {
    console.log(`✗ 帮助一致性检查 未通过（${errors.length} 项；缺失路径 token ${counts.missingPaths} 个）：`);
    for (const e of errors) console.log(` - ${e}`);
  } else {
    console.log('✓ 帮助一致性检查通过：help-topics 路径全部可达，page.json↔atomId 双向一致，help-view 无硬编码日期且引用 updatedAt，topic 字段完整。');
  }
  if (strict && errors.length) process.exit(1);
  process.exit(0);
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) main();
