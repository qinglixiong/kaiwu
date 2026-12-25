#!/usr/bin/env node
// S72 analyze：开发契约 v1 静态分析器（本地运行时依赖 / core 依赖方向 / 裸副作用 / 密钥 / 用例元数据 / 策略覆盖 / 实体归属 / schema 版本）
// 正本：platform/contracts/D08_port/contracts/development-contract.md
// 口径：platform/contracts/D08_port/contracts/runtime-portability.md §0-C（HTTP 请求-响应服务 tier-independent，只要求 outboundHttp）
// 用法：node platform/delivery/I01_build/tools/portability-analyze.mjs <path> [--json|--md]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RULES = {
  'runtime-local': { severity: 'warning', message: '本地运行时依赖：Bun 专有 API / 本地 SQLite / TCP 数据库驱动 / 常驻服务骨架 / 本地盘 / Node 内置（需迁移到端口或选服务端档）' },
  'core-boundary': { severity: 'blocking', message: 'core 不得 import 框架/驱动/DB/HTTP 客户端/运行时' },
  'env-check': { severity: 'blocking', message: '不得直接读取 process.env / import.meta.env / NODE_ENV（配置经 Config 端口注入）' },
  'bare-fetch-side-effect': { severity: 'blocking', message: '核心/页面不得裸 fetch/axios 产生副作用（须声明 effect + Transactional Outbox）' },
  'secret-literal': { severity: 'warning', message: '疑似硬编码凭据/令牌字面量（仅风险告知，不阻断；值由环境/密钥服务注入）' },
  'credential-surface': { severity: 'info', message: '凭据目录/密钥文件/客户端特权令牌（仅风险告知，不阻断）' },
  'external-http': { severity: 'info', message: '外部 HTTP 请求-响应服务（tier-independent，仅要求 outboundHttp，不计入迁移项）' },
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
  externalHttp: /\bfetch\s*\(|\baxios\s*(?:\.(?:get|post|put|patch|delete|request)\s*)?\(|\b(?:http|https)\.request\s*\(|\b(?:got|ky)\s*\(|\bXMLHttpRequest\b|\bnode-fetch\b|\bundici\b|\bnew\s+Request\s*\(/i,
  timer: /\b(?:setTimeout|setInterval|setImmediate)\s*\(|\bnew\s+Worker\s*\(/,
  secretLiteral: /(?:['"](?:sk-[A-Za-z0-9_-]{12,}|service_role[_-][A-Za-z0-9_-]+|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----)['"]|\b(?:apiKey|api_key|secret|password|passwd|token)\s*[:=]\s*['"][^'"$`{][^'"]{5,}['"])/i,
  pageDirectPort: /(?:from\s*|import\s*\()\s*['"][^'"]*(?:ports?\/|D08_port|localStorage|indexedDB|sessionStorage|fetch)[^'"]*['"]|\bctx\.port\s*\(/,
  pageBranch: /\bif\s*\(\s*(?:tier|platform|isStatic|deliveryTier|runtimeTarget)\b|\bif\s*\([^)]*(?:deliveryTier|isStatic)\s*\)/,
  authzInline: /\bif\s*\(\s*(?:user\.)?role\s*={2,3}\s*['"]|\bif\s*\([^)]*\broles?\.(?:includes|has)\b/,
  logSensitive: /\b(?:console\.(?:log|info|warn|error)|logger\.\w+)\s*\([^)]*(?:password|passwd|token|secret|idCard|phone)\b/i,
  moduleMutable: /^(?:export\s+)?(?:let|var)\s+(?![A-Z][A-Z0-9_]*\s*=)[A-Za-z_$]/,
  frameworkClient: /(?:from\s*|import\s*\(|require\s*\()\s*['"](react|vue|svelte|@angular\/core|express|fastify|koa|hono|axios|node-fetch|got|undici|mysql2|pg|postgres|mongodb|mongoose|redis|ioredis|better-sqlite3|sqlite3|@supabase\/supabase-js|firebase)['"]/,
};

/** 本地运行时依赖识别（按优先级归类；一项可命中多类，primary 取首项）。
 *  不含“外部 HTTP 请求-响应服务”——按新口径后者 tier-independent，只要求 outboundHttp。 */
const LOCAL_RUNTIME_DETECTORS = [
  ['bun-runtime', /\bbun:[A-Za-z0-9_/-]+|\bBun\.\w+|\bBun\s*\{\s*(?:serve|sqlite|password|file)/],
  ['local-sqlite', /\b(?:better-sqlite3|node:sqlite|bun:sqlite|sqlite3|DatabaseSync|sqlite_master)\b|\bnew\s+Database\s*\([^)]*(?:['"][^'"]*\.(?:db|sqlite3?|sqlite)['"]|['"]file:|\bcwd\b|\bpath\b|\b__dirname\b)|\bPRAGMA\s+(?:journal_mode|foreign_keys|busy_timeout)\b/i],
  ['tcp-driver', /(?:(?:from\s*|import\s*\(|require\s*\()\s*['"](?:mysql2?|pg|postgres|postgresql|mongodb|mongoose|ioredis|redis|mssql|oracledb|tedious|knex|sequelize|typeorm|amqplib)(?:\/[^'"]*)?['"])|\b(?:mysql2|createPool|createConnection|Pool\.connect|Client\.connect)\b/],
  ['always-on-server', /(?:(?:from\s*|import\s*\(|require\s*\()\s*['"](?:express|koa|fastify|hono|@nestjs\/core|egg|ws|socket\.io|node:http|node:https|http|https|net)(?:\/[^'"]*)?['"])|\b(?:Bun\.serve|Deno\.serve|http\.createServer|https\.createServer|net\.createServer|app\.listen|server\.listen|express\s*\(|new\s+Koa\s*\(|Fastify\s*\(|Hono\s*\(|WebSocketServer)\b/],
  ['local-fs', /\b(?:node:fs|fs\/promises|multer|diskStorage|readFileSync|writeFileSync|appendFileSync|readdirSync|mkdirSync|existsSync|createReadStream|createWriteStream|unlinkSync|rmSync|file_put_contents|readFile|writeFile)\b|\bfrom\s+['"]fs['"]|\bfile_get_contents\s*\(\s*['"](?!php:\/\/)|\bfopen\s*\(\s*['"](?!php:\/\/)/],
  ['node-builtin', /(?:from\s*|import\s*\(|require\s*\()\s*['"](?:node:)?(?:fs|path|child_process|net|worker_threads|http|https|os|stream|crypto|buffer|url|util|timers|cluster|dgram|dns|tls|zlib|readline|v8|vm|perf_hooks|module)(?:\/[^'"]*)?['"]|\b(?:execSync|spawnSync|fork|spawn)\s*\(/],
  ['process-state', /\b(?:express-session|sessionStore|worker_threads|process\.(?:on|exit|cwd|pid)|globalThis\.)|^(?:export\s+)?(?:let|var)\s+(?![A-Z][A-Z0-9_]*\s*=)[A-Za-z_$]|(?:session|store|cache|lock|queue|sessions|clients)\s*=\s*new\s+(?:Map|Set|WeakMap|WeakSet)\s*\(/i],
  ['platform-global', /\bBuffer\.|\bnew\s+TextEncoder\b|\bnew\s+TextDecoder\b/],
  ['env-injection', RE.envCheck],
  ['timer', RE.timer],
];

const CATEGORY_ACTION = {
  'bun-runtime': 'Bun 专有 API/模块 → 改 Node 请求级函数入口或平台垫片',
  'local-sqlite': '本地 SQLite 文件 → 换 Turso SQL over HTTP / Data API（tier-independent）或本机集合',
  'tcp-driver': '走 TCP 的 npm 驱动 → 换 HTTP 数据端适配器（Turso/MySQL Data API/PostgREST）',
  'always-on-server': 'Express/Koa/常驻监听骨架 → 拆为请求级 handler（云函数）或保留常驻档',
  'local-fs': '本地盘/上传目录 → OSS 对象存储签名直传或内置 KV（≤65535）',
  'node-builtin': 'Node 内置模块 → 平台垫片 / Web API / 端口抽象',
  'process-state': '进程内会话/顶层可变状态 → 外置会话表 / 无状态 handler',
  'platform-global': 'Buffer/TextEncoder/TextDecoder → 平台垫片（热铁盒缺失范围待实测）',
  'env-injection': 'process.env / 构建期 env → Config 端口注入 / 平台密钥注入',
  'timer': 'setTimeout/setInterval/Worker → Scheduler 端口或 /tick 外部触发',
  'native-dep': '原生依赖 → 移除或改纯 HTTP/WASM 方案',
  'other-local-runtime': '本地运行时依赖 → 端口化或替换实现',
};

const isComment = (line) => /^\s*(?:\/\/|\*|\/\*)/.test(line);
const isTest = (file) => /(?:^|\/)(?:tests?|__tests__|__fixtures__|__mocks__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file);
const isPage = (file) => /(?:pages?|views?|screens?|components?)\//.test(file) && !isTest(file);
const isCore = (file) => /(?:^|\/)(?:core|domain|usecase|use-cases|application)\//.test(file) && !isTest(file);
const isAdapterOrInfra = (file) => /(?:adapters?|infra|drivers?|composition|entry|server|worker)\//.test(file);

const TOOLING_PATH = /(?:^|\/)(?:scripts?|tools?|tooling|tests?|__tests__|__fixtures__|__mocks__|fixtures?|docs?|文档|工作区|\.agents|\.trae|\.codebuddy|\.workbuddy|\.cursor|\.vscode|\.githooks|\.github|artifacts|参考|交付样例|设计稿|\.npm-cache|\.base-runtime|\.app-framework|\.svelte-kit|coverage|test-results|_prerepair_backup|vendor|logs|uploads|verify-shots|preview|\.releases|releases|_archive|_archive_old|_backup|备份|开工)(?:\/|$)/i;
const TOOLING_FILE = /(?:^|\/)(?:vite|vitest|playwright|tsconfig|eslint|package)\..*$|(?:^|\/)\.env(?:\..*)?$|(?:^|\/)build\.json$|^_sim_.*\.(?:mjs|js|ts)$/i;
const CLIENT_PATH = /(?:^|\/)(?:frontend|client|public|assets|apps\/web|packages\/(?:ui|shell|tokens)|scaffold-vue|scaffold-system\/vue)(?:\/|$)/i;
const ROOT_CLIENT_PATH = /^(?:src|app\/src)(?:\/|$)/;
const SERVER_IN_CLIENT = /(?:^|\/)(?:server|api|lib\/server)(?:\/|$)|\.server\.[cm]?[jt]sx?$/;
const DESKTOP_PATH = /(?:^|\/)(?:electron|desktop\/desktop)(?:\/|$)/i;
const CREDENTIAL_NAME = /(?:密钥|secrets?|credentials?|\.secrets\.json|\.env|turso\.json|_secrets\.node\.js|config\.php)$/i;

/** 文件区带：tooling（开发/构建/测试期，不计运行态迁移）、client（浏览器端）、desktop（桌面壳，不进热铁盒 web 档）、runtime（服务端/云函数/共享）。 */
export function zoneOf(file) {
  if (isTest(file) || TOOLING_PATH.test(file) || TOOLING_FILE.test(file)) return 'tooling';
  if (DESKTOP_PATH.test(file)) return 'desktop';
  if (CLIENT_PATH.test(file)) return 'client';
  if (ROOT_CLIENT_PATH.test(file) && !SERVER_IN_CLIENT.test(file)) return 'client';
  if (/^(?:app|main)\.(?:js|mjs)$/.test(file)) return 'client';
  return 'runtime';
}

function classifyLocalRuntime(line) {
  if (/\bbun:test\b|\bBun\.test\b/.test(line)) return [];
  const cats = [];
  for (const [cat, re] of LOCAL_RUNTIME_DETECTORS) if (re.test(line)) cats.push(cat);
  return cats;
}

function externalHttpService(line) {
  if (/\/v2\/pipeline|libsql:\/\/|turso/i.test(line)) return 'Turso SQL over HTTP';
  if (/oss-|aliyuncs|myqcloud|cos\.|s3\.|objectstorage/i.test(line)) return 'OSS/对象存储 HTTP API';
  if (/data-api|postgrest|supabase|firebase|pocketbase|restdb/i.test(line)) return 'Data API / BaaS HTTP';
  if (/https?:\/\//.test(line)) return '外部 HTTP API';
  return 'HTTP API（同源或相对路径）';
}

/** 纯函数：扫描单份源码。role 可显式指定 core/page/test/adapter/general；未给时按路径推断。
 *  zone 可显式传入（相对项目根路径的区带），未给时按 file 推断。 */
export function analyzeSource(text, file = '<memory>', role, zone) {
  const r = role || (isTest(file) ? 'test' : isPage(file) ? 'page' : isCore(file) ? 'core' : isAdapterOrInfra(file) ? 'adapter' : 'general');
  const z = zone || zoneOf(file);
  const findings = [];
  const add = (ruleId, line, textLine, extra = {}) =>
    findings.push({ rule: ruleId, severity: RULES[ruleId].severity, message: RULES[ruleId].message, file, line, excerpt: textLine.trim().slice(0, 140), ...extra });

  String(text).split('\n').forEach((line, i) => {
    if (isComment(line)) return;
    const n = i + 1;
    const cats = z === 'runtime' ? classifyLocalRuntime(line) : [];

    // ① 本地运行时依赖（仅运行态文件计入迁移清单；开发脚本与浏览器端不计）
    // timer / 模块顶层可变状态由独立规则记录，避免同一行重复计数
    const coveredBySpecificRule = cats.every((c) => c === 'timer' || c === 'process-state') && (RE.timer.test(line) || RE.moduleMutable.test(line));
    if (cats.length && !coveredBySpecificRule) {
      add('runtime-local', n, line, {
        factClass: 'local-runtime', category: cats[0], categories: cats,
        ruleCode: `runtime-local/${cats[0]}`, suggestedAction: CATEGORY_ACTION[cats[0]],
      });
    }
    // ② 开发契约规则（core 依赖方向 / env 注入 / 页面直连 / 平台分支）
    if (r === 'core' && (RE.frameworkClient.test(line) || RE.runtimeLocal.test(line) || cats.length)) add('core-boundary', n, line, { factClass: 'contract' });
    if (z === 'runtime' && RE.envCheck.test(line)) add('env-check', n, line, { factClass: 'local-runtime', category: 'env-injection', ruleCode: 'env-check/env-injection', suggestedAction: CATEGORY_ACTION['env-injection'] });
    if (r === 'page' && RE.pageDirectPort.test(line)) add('page-direct-port', n, line, { factClass: 'contract' });
    if (r === 'page' && RE.pageBranch.test(line)) add('page-platform-branch', n, line, { factClass: 'contract' });

    // ③ 外部 HTTP 请求-响应服务：tier-independent，只要求 outboundHttp，不计入迁移项
    if (RE.externalHttp.test(line)) {
      add('external-http', n, line, {
        factClass: 'tier-independent', category: externalHttpService(line),
        ruleCode: 'external-http', requires: ['outboundHttp'],
      });
    }
    if (RE.bareFetch.test(line)) {
      if (r === 'test') add('test-live-service', n, line, { factClass: 'contract' });
      else if (r === 'core' || (z === 'runtime' && r !== 'adapter' && /fetch\s*\(\s*['"`]\/(?!\/)/.test(line))) {
        add('bare-fetch-side-effect', n, line, { factClass: 'contract' });
      }
    }

    // ④ 凭据与敏感面：只进风险告知，不阻断、不计迁移工作量
    if (RE.secretLiteral.test(line) && r !== 'adapter') {
      add('secret-literal', n, line, { factClass: 'risk-notice', category: 'hardcoded-secret', ruleCode: 'secret-literal(risk)' });
    }
    if (z === 'client' && /tursoToken|service_role|密钥\/|_secrets\.node\.js|api[_-]?key\s*[:=]/i.test(line)) {
      add('credential-surface', n, line, { factClass: 'risk-notice', category: 'client-privileged-token', ruleCode: 'credential-surface/client' });
    }
    if (RE.authzInline.test(line)) add('authz-inline', n, line, { factClass: 'contract' });
    if (RE.logSensitive.test(line)) add('log-sensitive', n, line, { factClass: 'contract' });
    if (z === 'runtime' && RE.timer.test(line)) {
      add('timer', n, line, { factClass: 'local-runtime', category: 'timer', ruleCode: 'timer', suggestedAction: CATEGORY_ACTION.timer });
    }
    if (z === 'runtime' && RE.moduleMutable.test(line)) {
      add('module-mutable-state', n, line, { factClass: 'local-runtime', category: 'process-state', ruleCode: 'module-mutable-state', suggestedAction: CATEGORY_ACTION['process-state'] });
    }
  });
  return { file, role: r, zone, findings };
}

function groupMigration(deps) {
  const groups = new Map();
  for (const d of deps) {
    const key = d.category || 'other-local-runtime';
    if (!groups.has(key)) groups.set(key, { category: key, ruleCode: d.ruleCode || `runtime-local/${key}`, files: new Set(), hits: 0, suggestedAction: CATEGORY_ACTION[key] || CATEGORY_ACTION['other-local-runtime'] });
    const g = groups.get(key);
    g.files.add(d.file);
    g.hits++;
  }
  return [...groups.values()].map((g) => ({ ...g, files: [...g.files].sort(), fileCount: g.files.size })).sort((a, b) => b.fileCount - a.fileCount || a.category.localeCompare(b.category));
}

/** 可解释粗估：每类基础 0.5 人日 + 每命中文件 0.2 人日（单类文件数上限 30 防止生成物放大）；契约缺失与外部 HTTP 不计入。 */
function estimateEffort(items) {
  const breakdown = items.map((g) => {
    const countedFiles = Math.min(g.fileCount, 30);
    const days = Number((0.5 + countedFiles * 0.2).toFixed(1));
    return { category: g.category, fileCount: g.fileCount, countedFiles, days, formula: `0.5 + 0.2 × min(${g.fileCount}, 30)` };
  });
  const total = breakdown.reduce((s, b) => s + b.days, 0);
  return { effortDays: Number(total.toFixed(1)), breakdown };
}

function directTierOf({ localRuntimeDeps, tierIndependentServices, migrationItems }) {
  if (localRuntimeDeps.length === 0) {
    return tierIndependentServices.length > 0 ? 'G1（纯静态 + 外部 HTTP 服务，tier-independent）' : 'G0（纯静态本机）';
  }
  const cats = new Set(migrationItems.map((x) => x.category));
  if (cats.has('always-on-server') || cats.has('tcp-driver') || cats.has('local-fs')) {
    return '无现成直投档：需迁移到 G3（云函数 + HTTP 数据端 + OSS）或保留 G4/G5/G6 常驻档';
  }
  return '无现成直投档：需迁移到 G3（请求级函数 + 平台垫片/HTTP 数据端）';
}

function commonRoot(paths) {
  if (!paths.length) return '';
  let prefix = paths[0].replace(/\\/g, '/').split('/').slice(0, -1).join('/');
  if (!prefix) return '';
  for (const p of paths.slice(1)) {
    const norm = p.replace(/\\/g, '/');
    while (prefix && norm !== prefix && !norm.startsWith(prefix + '/')) prefix = prefix.split('/').slice(0, -1).join('/');
    if (!prefix) break;
  }
  return prefix;
}

export function analyzeFiles(files, opts = {}) {
  const all = [];
  const root = opts.root || commonRoot(files.map((f) => typeof f === 'string' ? f : f.file));
  for (const f of files) {
    const file = typeof f === 'string' ? f : f.file;
    let text;
    try { text = typeof f === 'string' ? (opts.readFile ? opts.readFile(f) : fs.readFileSync(f, 'utf8')) : f.text; }
    catch { continue; }
    const relFile = root ? path.relative(root, file).split(path.sep).join('/') : file;
    const zone = zoneOf(relFile);
    all.push(...analyzeSource(text, file, typeof f === 'object' ? f.role : undefined, zone).findings);
  }
  const blocking = all.filter((x) => x.severity === 'blocking').length;
  const warnings = all.filter((x) => x.severity === 'warning').length;
  const info = all.length - blocking - warnings;
  const score = Math.max(0, 100 - blocking * 15 - warnings * 3);
  const localRuntimeDeps = all.filter((x) => x.factClass === 'local-runtime');
  const tierIndependentServices = all.filter((x) => x.factClass === 'tier-independent');
  const riskNotices = all.filter((x) => x.factClass === 'risk-notice');
  for (const p of opts.credentialPaths || []) {
    riskNotices.push({ rule: 'credential-surface', severity: 'info', factClass: 'risk-notice', category: 'credential-path', ruleCode: 'credential-surface/path', file: p, line: 0, excerpt: p, message: RULES['credential-surface'].message });
  }
  const migrationItems = groupMigration(localRuntimeDeps);
  const effort = estimateEffort(migrationItems);
  const suggestedTiers = localRuntimeDeps.length > 0 ? ['G3', 'G4', 'G5', 'G6'] : tierIndependentServices.length > 0 ? ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'] : ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'];
  return {
    findings: all, blocking, warnings, info, score, suggestedTiers,
    needsMigration: localRuntimeDeps,
    effortDays: effort.effortDays,
    effortBreakdown: effort.breakdown,
    effortNote: '按命中文件与类别粗估（每类 0.5 + 每文件 0.2 人日，单类上限 30 文件）；契约缺失与外部 HTTP 服务不计入',
    localRuntimeDeps, tierIndependentServices, riskNotices,
    credentialPaths: (opts.credentialPaths || []).slice(),
    migrationItems,
    directTier: directTierOf({ localRuntimeDeps, tierIndependentServices, migrationItems }),
    requires: { outboundHttp: tierIndependentServices.length > 0 },
  };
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

export function analyzeProject({ files = [], manifest, useCases = [], entities = [], policies = [], credentialPaths = [], root } = {}) {
  const scan = analyzeFiles(files, { credentialPaths, root });
  const contract = validateContract({ manifest, useCases, entities, policies });
  const contractBlocking = contract.issues.filter((x) => !['authz-inline'].includes(x.rule)).length;
  const score = Math.max(0, scan.score - contractBlocking * 5);
  return { ...scan, score, contract, contractBlocking, ok: scan.blocking === 0 && contract.ok };
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'out', 'data', '数据', '临时', '快照', '.screenshots', 'tests', 'test', 'docs',
  '.agents', '.trae', '.codebuddy', '.workbuddy', '.cursor', '.vscode', '.githooks', '.github', 'artifacts', '参考', '交付样例',
  '设计稿', '工作区', '.npm-cache', '.base-runtime', '.app-framework', '.svelte-kit', 'coverage', 'test-results',
  '_prerepair_backup', 'vendor', 'logs', 'uploads', 'verify-shots', 'preview', 'build', 'output', '__fixtures__', '__mocks__',
  '.releases', 'releases', '_archive', '_archive_old', '_backup', '备份', '开工']);
const SOURCE_EXT = /\.(mjs|js|cjs|ts|mts|tsx|vue|php|py)$/;
const MAX_FILE_BYTES = 1024 * 1024;

export function walk(dir, out = [], credentials = []) {
  if (!fs.existsSync(dir)) return { files: out, credentials };
  const stat = fs.statSync(dir);
  if (stat.isFile()) {
    if (SOURCE_EXT.test(dir) && stat.size <= MAX_FILE_BYTES) out.push(dir);
    if (CREDENTIAL_NAME.test(path.basename(dir)) && !/\.(mjs|js|cjs|ts|mts|tsx|vue|php|py)$/.test(dir)) credentials.push(dir);
    return { files: out, credentials };
  }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name) || /^_sim_.*\.(?:mjs|js|ts)$/.test(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (/(?:^|[/\\])(?:密钥|secrets?|credentials?)$/i.test(e.name)) credentials.push(p);
      walk(p, out, credentials);
    } else if (SOURCE_EXT.test(e.name)) {
      if (fs.statSync(p).size <= MAX_FILE_BYTES) out.push(p);
      if (CREDENTIAL_NAME.test(e.name)) credentials.push(p);
    } else if (CREDENTIAL_NAME.test(e.name)) credentials.push(p);
  }
  return { files: out, credentials };
}

export function reportMarkdown(r, root = '.') {
  const lines = [
    '# 可移植性分析报告（analyze）', '',
    `- 根路径：\`${root}\``,
    `- 代码扫描：blocking ${r.blocking} / warning ${r.warnings} / info ${r.info}；代码分 ${r.score}/100`,
    `- 建议目标档：${r.suggestedTiers.join(' / ')}；直投判断：${r.directTier || '见本地依赖清单'}`,
    `- 预估迁移工作量：**${r.effortDays} 人日**（按命中文件与类别粗估；契约校验问题与外部 HTTP 服务不计入）`, '',
    '## 代码扫描结论', '',
    '### 本地运行时依赖（需迁移）', '',
  ];
  const deps = r.localRuntimeDeps || r.findings.filter((x) => x.factClass === 'local-runtime');
  if (!deps.length) lines.push('无本地运行时依赖命中。');
  else {
    lines.push('| 文件 | 行 | 规则码 | 类别 | 摘录 |', '|---|---|---|---|---|');
    for (const f of deps.slice(0, 200)) lines.push(`| ${f.file} | ${f.line} | ${f.ruleCode || f.rule} | ${f.category || '-'} | ${String(f.excerpt).replace(/\|/g, '\\|')} |`);
  }
  const svc = r.tierIndependentServices || [];
  lines.push('', `### 外部 HTTP 请求-响应服务（tier-independent，仅要求 outboundHttp，不计迁移；${svc.length} 处）`, '');
  for (const s of svc.slice(0, 30)) lines.push(`- ${s.file}:${s.line} [${s.category}] ${s.excerpt}`);
  const risks = r.riskNotices || [];
  lines.push('', `### 风险告知（凭据面，不阻断；${risks.length} 项）`, '');
  for (const n of risks.slice(0, 30)) lines.push(`- ${n.file}:${n.line} [${n.ruleCode || n.rule}] ${n.excerpt}`);
  const issues = r.contract?.issues || r.contractIssues || [];
  lines.push('', '## 契约校验（与代码扫描分开呈现；不计入迁移工作量）', '');
  if (!issues.length) lines.push('无契约校验问题（或未提供契约数据）。');
  else for (const i of issues.slice(0, 100)) lines.push(`- [${i.rule}] ${i.target}: ${i.message}`);
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--')) || '.';
  const root = path.resolve(target);
  const { files, credentials } = walk(root);
  const result = analyzeProject({ files, root, credentialPaths: credentials.map((p) => path.relative(root, p).split(path.sep).join('/')) });
  const output = { root, filesScanned: files.length, ...result };
  if (args.includes('--json')) process.stdout.write(JSON.stringify(output, null, 2) + '\n');
  else if (args.includes('--md')) process.stdout.write(reportMarkdown(output, target) + '\n');
  else {
    console.log(`analyze: score=${result.score} blocking=${result.blocking} warnings=${result.warnings} contractIssues=${result.contract.issues.length} localRuntimeDeps=${result.localRuntimeDeps.length} externalHttp=${result.tierIndependentServices.length} suggested=${result.suggestedTiers.join('/')}`);
    for (const f of result.localRuntimeDeps.slice(0, 30)) console.log(`  ${f.file}:${f.line} [${f.ruleCode}] ${f.excerpt}`);
  }
  process.exitCode = result.ok ? 0 : 1;
}
