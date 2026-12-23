#!/usr/bin/env node
// S72 analyze：开发契约 v1 静态分析器（本地运行时依赖 / core 依赖方向 / 裸副作用 / 密钥 / 用例元数据 / 策略覆盖 / 实体归属 / schema 版本）
// 正本：platform/contracts/D08_port/contracts/development-contract.md
// 用法：node platform/delivery/I01_build/tools/portability-analyze.mjs <path> [--json|--md]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RULES = {
  'runtime-local': { severity: 'warning', message: '直引本地运行时/原生驱动/本地盘/SQLite（需迁移到端口或选服务端档）' },
  'core-boundary': { severity: 'blocking', message: 'core 不得 import 框架/驱动/DB/HTTP 客户端/运行时' },
  'env-check': { severity: 'blocking', message: '不得直接读取 process.env / import.meta.env / NODE_ENV（配置经 Config 端口注入）' },
  'bare-fetch-side-effect': { severity: 'blocking', message: '核心/页面不得裸 fetch/axios 产生副作用（须声明 effect + Transactional Outbox）' },
  'secret-literal': { severity: 'blocking', message: '代码不得含密钥字面量（值由环境注入，键只按名字引用）' },
  'page-direct-port': { severity: 'blocking', message: '页面不得直接 import 端口/存储/网络/环境判断' },
  'page-platform-branch': { severity: 'blocking', message: '页面不得出现平台/档位分支' },
  'authz-inline': { severity: 'warning', message: '不得散落 if(role===...) 鉴权（改声明式策略 DSL）' },
  'log-sensitive': { severity: 'blocking', message: '敏感字段不得进入日志' },
  'test-live-service': { severity: 'blocking', message: '单测不得连真实外部服务/真实密钥' },
  'timer': { severity: 'warning', message: '隐式定时器/后台线程（改 Scheduler/JobQueue 端口或服务端触发）' },
  'module-mutable-state': { severity: 'warning', message: '模块顶层可变状态（多实例不安全）' },
};

const RE = {
  runtimeLocal: /(?:from\s*|import\s*\(|require\s*\()\s*['"](?:node:|bun:)([^'"]*)['"]|(?:from\s*|import\s*\(|require\s*\()\s*['"](fs|path|child_process|net|worker_threads|http|https|os|stream|crypto|buffer|sqlite3?|mysql2?|pg|better-sqlite3|redis)(?:\/[^'"]*)?['"]|\bprocess\.env\b|\bBun\.\w+|\bnew\s+Database\s*\(['"]file:|\b(?:better-sqlite3|sqlite3)\.Database\b/,
  envCheck: /\bprocess\.env\b|\bimport\.meta\.env\b|\bNODE_ENV\b/,
  bareFetch: /\bfetch\s*\(|\baxios\.(?:get|post|put|patch|delete|request)\s*\(|\baxios\s*\(/,
  timer: /\b(?:setTimeout|setInterval|setImmediate)\s*\(|\bnew\s+Worker\s*\(/,
  secretLiteral: /(?:['"](?:sk-[A-Za-z0-9_-]{12,}|service_role[_-][A-Za-z0-9_-]+|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----)['"]|\b(?:apiKey|api_key|secret|password|passwd|token)\s*[:=]\s*['"][^'"$`{][^'"]{5,}['"])/i,
  pageDirectPort: /(?:from\s+|import\s*\()\s*['"][^'"]*(?:ports?\/|D08_port|localStorage|indexedDB|sessionStorage|fetch)[^'"]*['"]|\bctx\.port\s*\(/,
  pageBranch: /\bif\s*\(\s*(?:tier|platform|isStatic|deliveryTier|runtimeTarget)\b|\bif\s*\([^)]*(?:deliveryTier|isStatic)\s*\)/,
  authzInline: /\bif\s*\(\s*(?:user\.)?role\s*={2,3}\s*['"]|\bif\s*\([^)]*\broles?\.(?:includes|has)\b/,
  logSensitive: /\b(?:console\.(?:log|info|warn|error)|logger\.\w+)\s*\([^)]*(?:password|passwd|token|secret|idCard|phone)\b/i,
  moduleMutable: /^(?:export\s+)?(?:let|var)\s+[A-Za-z_$]/,
  frameworkClient: /(?:from\s*|import\s*\(|require\s*\()\s*['"](react|vue|svelte|@angular\/core|express|fastify|koa|hono|axios|node-fetch|got|undici|mysql2|pg|better-sqlite3|sqlite3|@supabase\/supabase-js|firebase)['"]/,
};

const isComment = (line) => /^\s*(?:\/\/|\*|\/\*)/.test(line);
const isTest = (file) => /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[cm]?js$/.test(file);
const isPage = (file) => /(?:pages?|views?|screens?|components?)\//.test(file) && !isTest(file);
const isCore = (file) => /(?:^|\/)(?:core|domain|usecase|use-cases|application)\//.test(file) && !isTest(file);
const isAdapterOrInfra = (file) => /(?:adapters?|infra|drivers?|composition|entry|server|worker)\//.test(file);

/** 纯函数：扫描单份源码。role 可显式指定 core/page/test/adapter/general；未给时按路径推断。 */
export function analyzeSource(text, file = '<memory>', role) {
  const r = role || (isTest(file) ? 'test' : isPage(file) ? 'page' : isCore(file) ? 'core' : isAdapterOrInfra(file) ? 'adapter' : 'general');
  const findings = [];
  const add = (ruleId, line, textLine) => findings.push({ rule: ruleId, severity: RULES[ruleId].severity, message: RULES[ruleId].message, file, line, excerpt: textLine.trim().slice(0, 140) });
  String(text).split('\n').forEach((line, i) => {
    if (isComment(line)) return;
    if (r === 'core' && (RE.frameworkClient.test(line) || RE.runtimeLocal.test(line))) add('core-boundary', i + 1, line);
    if (RE.runtimeLocal.test(line)) add('runtime-local', i + 1, line);
    if (RE.envCheck.test(line)) add('env-check', i + 1, line);
    if (RE.bareFetch.test(line) && (r === 'core' || r === 'page' || r === 'general')) {
      if (r === 'test') add('test-live-service', i + 1, line);
      else add('bare-fetch-side-effect', i + 1, line);
    }
    if (RE.secretLiteral.test(line) && r !== 'adapter') add('secret-literal', i + 1, line);
    if (r === 'page' && RE.pageDirectPort.test(line)) add('page-direct-port', i + 1, line);
    if (r === 'page' && RE.pageBranch.test(line)) add('page-platform-branch', i + 1, line);
    if (RE.authzInline.test(line)) add('authz-inline', i + 1, line);
    if (RE.logSensitive.test(line)) add('log-sensitive', i + 1, line);
    if (RE.timer.test(line)) add('timer', i + 1, line);
    if (RE.moduleMutable.test(line)) add('module-mutable-state', i + 1, line);
  });
  return { file, role: r, findings };
}

export function analyzeFiles(files, opts = {}) {
  const all = [];
  for (const f of files) {
    const file = typeof f === 'string' ? f : f.file;
    const text = typeof f === 'string' ? (opts.readFile ? opts.readFile(f) : fs.readFileSync(f, 'utf8')) : f.text;
    all.push(...analyzeSource(text, file, typeof f === 'object' ? f.role : undefined).findings);
  }
  const blocking = all.filter((x) => x.severity === 'blocking').length;
  const warnings = all.length - blocking;
  const score = Math.max(0, 100 - blocking * 15 - warnings * 3);
  const needsServer = all.some((x) => ['runtime-local', 'timer'].includes(x.rule) || /mysql2|pg|worker_threads|child_process|net|http|createServer|listen/.test(x.excerpt));
  const hasOutbound = all.some((x) => /fetch|axios|http|https/.test(x.excerpt));
  const suggestedTiers = needsServer ? ['G3', 'G4', 'G5', 'G6'] : hasOutbound ? ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'] : ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'];
  return { findings: all, blocking, warnings, score, suggestedTiers, needsMigration: all.filter((x) => x.rule !== 'module-mutable-state'), effortDays: Number(((blocking * 0.5) + (warnings * 0.1)).toFixed(1)) };
}

const REQUIRED_USE_CASE = ['id', 'intent', 'io', 'preconditions', 'stateMachine', 'authorization', 'idempotencyKey', 'transactionBoundary', 'sideEffectDelivery', 'conflictPolicy', 'events', 'errors', 'performanceBudget'];
const REQUIRED_ENTITY = ['schemaVersion', 'name', 'fields', 'id', 'userId', 'tenantId', 'version', 'syncState', 'updatedAt', 'deletedAt', 'sensitiveLevel', 'conflictGranularity', 'migration'];
const BANNED_MANIFEST_KEYS = ['deploymentTarget', 'topology', 'tier', 'engine', 'adapter', 'adapters', 'vendor', 'provider', 'cloud', 'runtimeTarget', 'deliveryTier'];

/** 开发契约 v1 结构校验（不依赖 ajv）：manifest/useCases/entities/policies。 */
export function validateContract({ manifest, useCases = [], entities = [], policies = [] } = {}) {
  const issues = [];
  const add = (rule, target, message) => issues.push({ rule, target, message });
  if (manifest) {
    for (const k of Object.keys(manifest)) if (BANNED_MANIFEST_KEYS.includes(k)) add('manifest-intent-only', k, `manifest 不得出现部署/实现字段 ${k}`);
    for (const k of ['schemaVersion', 'roles', 'modules', 'entities', 'useCases', 'externalServices', 'dataScale', 'consistency', 'trustExpectation', 'devices']) if (!(k in manifest)) add('manifest-required', k, `manifest 缺 ${k}`);
    if (manifest.schemaVersion !== 'kaiwu.manifest/1') add('manifest-schema-version', 'schemaVersion', 'manifest schemaVersion 必须 kaiwu.manifest/1');
    for (const m of manifest.modules || []) if (typeof m.required !== 'boolean') add('manifest-module-required', m.id, '模块必须声明 required（必需/可选）');
    const raw = JSON.stringify(manifest || {});
    if (/"(?:tier|engine|adapter|vendor|provider)":/.test(raw)) add('manifest-intent-only', 'manifest', 'manifest 含实现/厂商字段');
  }
  for (const u of useCases) {
    for (const k of REQUIRED_USE_CASE) if (!(k in u) || u[k] === undefined) add('use-case-required', u.id || '?', `用例缺 10 项之一：${k}`);
    if (u.idempotencyKey && (typeof u.idempotencyKey !== 'object' || typeof u.idempotencyKey.required !== 'boolean')) add('use-case-idempotency', u.id, 'idempotencyKey 必须声明 required/source');
    if (u.transactionBoundary && !['single-store', 'none'].includes(u.transactionBoundary.kind)) add('use-case-tx', u.id, 'transactionBoundary 仅 single-store|none');
    if (u.conflictPolicy && !['LWW', 'field-merge', 'server-rule', 'manual', 'CRDT'].includes(u.conflictPolicy)) add('use-case-conflict', u.id, 'conflictPolicy 必须五选一');
    if (u.sideEffectDelivery && !['at-most-once', 'at-least-once', 'exactly-once-effect'].includes(u.sideEffectDelivery.semantics)) add('use-case-delivery', u.id, '交付语义必须 at-most-once|at-least-once|exactly-once-effect');
    if (u.stateMachine) {
      const states = new Set(u.stateMachine.states || []);
      if (!states.has(u.stateMachine.initial)) add('use-case-state-machine', u.id, 'initial 不在 states 中');
      for (const t of u.stateMachine.transitions || []) if (!states.has(t.from) || !states.has(t.to)) add('use-case-state-machine', u.id, `迁移 ${t.from}->${t.to} 不在 states 中`);
    }
    if (!u.errors || !u.errors.length) add('use-case-errors', u.id, '必须声明错误表');
  }
  for (const e of entities) {
    for (const k of REQUIRED_ENTITY) if (!(k in e) || e[k] === undefined) add('entity-required', e.name || '?', `实体缺归属/契约字段 ${k}`);
    if (e.schemaVersion !== undefined && !(Number.isInteger(e.schemaVersion) && e.schemaVersion >= 1)) add('entity-schema-version', e.name, 'schemaVersion 必须 >=1 整数');
    if (e.conflictGranularity && !['row', 'field'].includes(e.conflictGranularity)) add('entity-conflict', e.name, 'conflictGranularity 仅 row|field');
    if (e.sensitiveLevel && !['public', 'internal', 'sensitive', 'secret'].includes(e.sensitiveLevel)) add('entity-sensitive', e.name, 'sensitiveLevel 不合法');
  }
  for (const p of policies) {
    if (p.defaultDeny !== true) add('policy-default-deny', p.schemaVersion || 'policy', '策略必须 defaultDeny:true');
    if (p.schemaVersion !== 'kaiwu.policy/1') add('policy-schema-version', 'policy', 'policy schemaVersion 必须 kaiwu.policy/1');
  }
  const policyActions = new Set();
  for (const p of policies) for (const r of p.rules || []) for (const a of r.actions || []) policyActions.add(a);
  for (const u of useCases) {
    const action = u.authorization?.action;
    if (!action) add('policy-coverage', u.id || '?', '用例缺 authorization.action');
    else if (policies.length && !policyActions.has(action)) add('policy-coverage', u.id, `动作 ${action} 未被策略覆盖`);
  }
  return { ok: issues.length === 0, issues };
}

export function analyzeProject({ files = [], manifest, useCases = [], entities = [], policies = [] } = {}) {
  const scan = analyzeFiles(files);
  const contract = validateContract({ manifest, useCases, entities, policies });
  const contractBlocking = contract.issues.filter((x) => !['authz-inline'].includes(x.rule)).length;
  const score = Math.max(0, scan.score - contractBlocking * 5);
  return { ...scan, score, contract, ok: scan.blocking === 0 && contract.ok };
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const stat = fs.statSync(dir);
  if (stat.isFile()) { if (/\.(mjs|js|cjs|ts)$/.test(dir)) out.push(dir); return out; }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'out'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(mjs|js|cjs|ts)$/.test(e.name)) out.push(p);
  }
  return out;
}

export function reportMarkdown(r, root = '.') {
  const lines = [`# 可移植性分析报告（analyze）`, '', `- 根路径：\`${root}\``, `- 评分：**${r.score}/100**（blocking ${r.blocking} / warning ${r.warnings} / 契约问题 ${r.contract.issues.length}）`, `- 建议目标档：${r.suggestedTiers.join(' / ')}`, `- 预估工作量：${r.effortDays} 人日`, '', '## 命中清单', ''];
  if (!r.findings.length) lines.push('无本地运行时依赖/契约违规命中。');
  else { lines.push('| 文件 | 行 | 规则 | 级别 | 摘录 |', '|---|---|---|---|---|'); for (const f of r.findings.slice(0, 200)) lines.push(`| ${f.file} | ${f.line} | ${f.rule} | ${f.severity} | ${String(f.excerpt).replace(/\|/g, '\\|')} |`); }
  if (r.contract.issues.length) { lines.push('', '## 契约问题', ''); for (const i of r.contract.issues) lines.push(`- [${i.rule}] ${i.target}: ${i.message}`); }
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--')) || '.';
  const files = walk(path.resolve(target));
  const result = analyzeProject({ files });
  if (args.includes('--json')) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  else if (args.includes('--md')) process.stdout.write(reportMarkdown(result, target) + '\n');
  else {
    console.log(`analyze: score=${result.score} blocking=${result.blocking} warnings=${result.warnings} contractIssues=${result.contract.issues.length} suggested=${result.suggestedTiers.join('/')}`);
    for (const f of result.findings.slice(0, 30)) console.log(`  ${f.file}:${f.line} [${f.rule}] ${f.message}`);
  }
  process.exitCode = result.ok ? 0 : 1;
}
