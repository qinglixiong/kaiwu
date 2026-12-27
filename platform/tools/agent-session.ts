#!/usr/bin/env node
/**
 * Kaiwu 会话身份（agent session identity）：让并行会话在 Git 分支、提交与汇报里可辨识。
 *
 * 机制（不是文档约定）：
 * 1. `worktree-new` / `init` 从宿主环境自动识别 软件(client) / 软件版本 / 模型 / 会话短码，
 *    由同一构造函数生成规范分支名，并把会话清单写入当前 worktree 的 gitdir
 *    （`<gitdir>/kaiwu-session.json`，不污染仓库文件、随 worktree 隔离）。
 * 2. `check` 校验：分支名与清单一致、基线之后每个提交都带同一身份的 Agent-* trailer;
 *    `--ci` 在 PR 上校验分支名与提交 trailer 一致（历史分支过渡放行，--strict 关闭放行）。
 * 3. `.githooks/prepare-commit-msg` 通过 `hook-prepare-commit` 自动补齐 trailer（可选启用）。
 *
 * 身份来源（以执行 AI 显式声明为主，环境变量只作辅助提示）：
 * 并行会话、同一目录多编程工具、同软件不同版本/发行版时，宿主环境变量并不可靠甚至不存在；
 * 因此身份由执行 AI 在开工时自行判断并通过参数声明（--client / --client-version / --model / --session），
 * CLI 只负责格式校验、规范化、落盘与门禁，不做"猜身份"。
 * 参数缺省时才回退读取宿主变量提示：
 *   client        : --client / KAIWU_AGENT_CLIENT / WORKBUDDY_APPLICATION_NAME 等软件名（slug）
 *   clientVersion : --client-version / KAIWU_AGENT_CLIENT_VERSION / WORKBUDDY_APP_VERSION（可缺省）
 *   model         : --model / KAIWU_AGENT_MODEL / CODEBUDDY_CURRENT_MODEL_ID
 *   session       : --session / KAIWU_AGENT_SESSION / CLAUDE_SESSION_ID / CODEBUDDY_*_REQUEST_ID
 * 关键字段（client / model）仍无法确定时直接失败并提示用参数声明，不猜测。
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SESSION_SCHEMA = 'kaiwu.agent-session/1';
export const TRAILER_CLIENT = 'Agent-Client';
export const TRAILER_MODEL = 'Agent-Model';
export const TRAILER_SESSION = 'Agent-Session';

const SLUG_RE = /^[a-z0-9][a-z0-9.-]*$/;
const TYPE_RE = /^[a-z][a-z0-9-]*$/;
const TOPIC_RE = /^[a-z0-9][a-z0-9-]*$/;
const SID_RE = /^[a-z0-9]{6}$/;
const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;
const DATE_RE = /^\d{8}$/;
const BRANCH_RE = /^([a-z][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)--([a-z0-9][a-z0-9.-]*)_([a-z0-9][a-z0-9.-]*)--(\d{8})-([a-z0-9]{6})$/;
const TRAILER_LINE_RE = /^(Agent-Client|Agent-Model|Agent-Session):\s*(.+?)\s*$/;
const AGENT_ANY_RE = /^Agent-(Client|Model|Session):/m;

export interface AgentIdentity {
  client: string;
  clientVersion?: string;
  model: string;
  sessionShort: string;
}

export interface SessionEvidence {
  appName?: string;
  bundleId?: string;
  locale?: string;
  sessionSource: string;
}

export interface DetectedIdentity {
  identity: AgentIdentity;
  evidence: SessionEvidence;
}

export interface IdentityOverrides {
  client?: string;
  clientVersion?: string;
  model?: string;
  session?: string;
}

export interface SessionManifest {
  schema: typeof SESSION_SCHEMA;
  identity: AgentIdentity;
  branch: string;
  baselineSha: string;
  createdAt: string;
  evidence: SessionEvidence;
}

export interface BranchParts {
  type: string;
  topic: string;
  client: string;
  model: string;
  date: string;
  sessionShort: string;
}

export interface CommitInfo {
  sha: string;
  /** 父提交 SHA 列表；长度 > 1 即合并提交（由集成者或托管平台产生） */
  parents: string[];
  message: string;
}

export interface ExpectedIdentity {
  client: string;
  model: string;
  sessionShort: string;
  clientVersion?: string;
}

export interface CheckOutcome {
  ok: boolean;
  mode: 'verified' | 'skipped' | 'legacy-warning' | 'failed';
  issues: string[];
  notes: string[];
  line?: string;
}

/* ------------------------------ 纯函数层 ------------------------------ */

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
}

function firstDefined(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function assertMatch(value: string, re: RegExp, label: string): string {
  if (!re.test(value)) throw new Error(`${label} 格式非法：${JSON.stringify(value)}（要求 ${String(re)}）`);
  return value;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function sessionShortFrom(sessionValue: string | undefined): { sessionShort: string; source: string } {
  if (sessionValue && sessionValue.trim()) {
    return { sessionShort: sha256Hex(sessionValue.trim()).slice(0, 6), source: 'host-session-id' };
  }
  return { sessionShort: crypto.randomBytes(3).toString('hex'), source: 'generated-random' };
}

export function detectIdentity(overrides: IdentityOverrides = {}, env: NodeJS.ProcessEnv = process.env): DetectedIdentity {
  const appName = firstDefined(env.WORKBUDDY_APPLICATION_NAME, env.WORKBUDDY_PRODUCT_NAME, env.WORKBUDDY_APP_NAME);
  const bundleId = firstDefined(env.__CFBundleIdentifier);
  const locale = firstDefined(env.WORKBUDDY_LOCALE, env.LC_ALL, env.LANG);

  const clientRaw = firstDefined(overrides.client, env.KAIWU_AGENT_CLIENT, appName ? slugify(appName) : undefined);
  if (!clientRaw) {
    throw new Error('无法确定执行软件（client）：请由执行 AI 用 --client 声明（如 workbuddy / workbuddy-cn / workbuddy-intl / claude-code），也可设置 KAIWU_AGENT_CLIENT');
  }
  const client = assertMatch(slugify(clientRaw), SLUG_RE, 'client');

  const versionRaw = firstDefined(overrides.clientVersion, env.KAIWU_AGENT_CLIENT_VERSION, env.WORKBUDDY_APP_VERSION);
  const clientVersion = versionRaw === undefined ? undefined : assertMatch(versionRaw, VERSION_RE, 'clientVersion');

  const modelRaw = firstDefined(overrides.model, env.KAIWU_AGENT_MODEL, env.CODEBUDDY_CURRENT_MODEL_ID);
  if (!modelRaw) {
    throw new Error('无法确定模型（model）：请由执行 AI 用 --model 声明（如 deepseek-v4.1-flash），也可设置 KAIWU_AGENT_MODEL');
  }
  const model = assertMatch(slugify(modelRaw), SLUG_RE, 'model');

  const sessionCandidates: Array<[string, string | undefined]> = [
    ['--session', overrides.session],
    ['KAIWU_AGENT_SESSION', env.KAIWU_AGENT_SESSION],
    ['CLAUDE_SESSION_ID', env.CLAUDE_SESSION_ID],
    ['CODEBUDDY_CONVERSATION_REQUEST_ID', env.CODEBUDDY_CONVERSATION_REQUEST_ID],
    ['CODEBUDDY_ROOT_REQUEST_ID', env.CODEBUDDY_ROOT_REQUEST_ID],
  ];
  let sessionShort: string | undefined;
  let sessionSource = 'generated-random';
  for (const [label, value] of sessionCandidates) {
    if (value && value.trim()) {
      sessionShort = sha256Hex(value.trim()).slice(0, 6);
      sessionSource = label;
      break;
    }
  }
  if (!sessionShort) sessionShort = crypto.randomBytes(3).toString('hex');

  const identity: AgentIdentity = {
    client,
    ...(clientVersion !== undefined ? { clientVersion } : {}),
    model,
    sessionShort,
  };
  const evidence: SessionEvidence = {
    sessionSource,
    ...(appName ? { appName } : {}),
    ...(bundleId ? { bundleId } : {}),
    ...(locale ? { locale } : {}),
  };
  return { identity, evidence };
}

export function formatDate(date: Date): string {
  const y = String(date.getFullYear());
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function buildBranchName(parts: BranchParts): string {
  assertMatch(parts.type, TYPE_RE, 'type');
  assertMatch(parts.topic, TOPIC_RE, 'topic');
  assertMatch(parts.client, SLUG_RE, 'client');
  assertMatch(parts.model, SLUG_RE, 'model');
  assertMatch(parts.date, DATE_RE, 'date');
  assertMatch(parts.sessionShort, SID_RE, 'sessionShort');
  return `${parts.type}/${parts.topic}--${parts.client}_${parts.model}--${parts.date}-${parts.sessionShort}`;
}

export function parseBranchName(branch: string): BranchParts | null {
  const match = BRANCH_RE.exec(branch.trim());
  if (!match) return null;
  return {
    type: match[1] as string,
    topic: match[2] as string,
    client: match[3] as string,
    model: match[4] as string,
    date: match[5] as string,
    sessionShort: match[6] as string,
  };
}

export function buildTrailers(identity: AgentIdentity): string {
  const client = identity.clientVersion ? `${identity.client}/${identity.clientVersion}` : identity.client;
  return [
    `${TRAILER_CLIENT}: ${client}`,
    `${TRAILER_MODEL}: ${identity.model}`,
    `${TRAILER_SESSION}: ${identity.sessionShort}`,
  ].join('\n');
}

export interface TrailerParse {
  client?: string;
  clientVersion?: string;
  model?: string;
  session?: string;
  problems: string[];
}

export function parseTrailers(message: string): TrailerParse {
  const problems: string[] = [];
  const found: Record<'client' | 'model' | 'session', string[]> = { client: [], model: [], session: [] };
  for (const rawLine of message.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = TRAILER_LINE_RE.exec(line);
    if (!match) continue;
    const key = match[1];
    const value = match[2] as string;
    if (key === TRAILER_CLIENT) found.client.push(value);
    else if (key === TRAILER_MODEL) found.model.push(value);
    else found.session.push(value);
  }
  const result: TrailerParse = { problems };
  if (found.client.length > 1) problems.push(`${TRAILER_CLIENT} 出现 ${found.client.length} 次`);
  if (found.model.length > 1) problems.push(`${TRAILER_MODEL} 出现 ${found.model.length} 次`);
  if (found.session.length > 1) problems.push(`${TRAILER_SESSION} 出现 ${found.session.length} 次`);
  const clientLine = found.client[0];
  if (clientLine !== undefined) {
    const pair = /^([a-z0-9][a-z0-9.-]*)(?:\/([0-9A-Za-z][0-9A-Za-z.+-]*))?$/.exec(clientLine);
    if (!pair) {
      problems.push(`${TRAILER_CLIENT} 格式应为 <client> 或 <client>/<version>：${clientLine}`);
    } else {
      const clientPart = pair[1];
      const versionPart = pair[2];
      if (clientPart === undefined) problems.push(`${TRAILER_CLIENT} 格式应为 <client> 或 <client>/<version>：${clientLine}`);
      else {
        result.client = clientPart;
        if (versionPart !== undefined) result.clientVersion = versionPart;
      }
    }
  }
  const modelLine = found.model[0];
  if (modelLine !== undefined) {
    if (SLUG_RE.test(modelLine)) result.model = modelLine;
    else problems.push(`${TRAILER_MODEL} 格式非法：${modelLine}`);
  }
  const sessionLine = found.session[0];
  if (sessionLine !== undefined) {
    if (SID_RE.test(sessionLine)) result.session = sessionLine;
    else problems.push(`${TRAILER_SESSION} 应为 6 位小写字母数字：${sessionLine}`);
  }
  return result;
}

export function validateCommitMessage(
  message: string,
  expected: ExpectedIdentity,
): { issues: string[]; clientVersion?: string } {
  const issues: string[] = [];
  const parsed = parseTrailers(message);
  for (const problem of parsed.problems) issues.push(problem);
  if (parsed.client === undefined && parsed.model === undefined && parsed.session === undefined) {
    issues.push('缺少 Agent-* trailer（需 Agent-Client / Agent-Model / Agent-Session 三行）');
    return { issues };
  }
  if (parsed.client === undefined) issues.push('缺少 Agent-Client trailer');
  else if (parsed.client !== expected.client) issues.push(`Agent-Client 与预期不一致：${parsed.client} ≠ ${expected.client}`);
  if (expected.clientVersion !== undefined && parsed.clientVersion !== expected.clientVersion) {
    issues.push(`Agent-Client 版本与预期不一致：${parsed.clientVersion ?? '缺失'} ≠ ${expected.clientVersion}`);
  }
  if (parsed.model === undefined) issues.push('缺少 Agent-Model trailer');
  else if (parsed.model !== expected.model) issues.push(`Agent-Model 与预期不一致：${parsed.model} ≠ ${expected.model}`);
  if (parsed.session === undefined) issues.push('缺少 Agent-Session trailer');
  else if (parsed.session !== expected.sessionShort) issues.push(`Agent-Session 与预期不一致：${parsed.session} ≠ ${expected.sessionShort}`);
  return parsed.clientVersion !== undefined ? { issues, clientVersion: parsed.clientVersion } : { issues };
}

/** 给 prepare-commit-msg 用：缺失时补齐；已有冲突值时不覆盖并报错。 */
export function ensureTrailersInMessage(message: string, identity: AgentIdentity): { message: string; appended: boolean; problems: string[] } {
  const parsed = parseTrailers(message);
  const present = parsed.client !== undefined || parsed.model !== undefined || parsed.session !== undefined || AGENT_ANY_RE.test(message);
  if (!present && parsed.problems.length === 0) {
    const body = message.replace(/\s*$/, '');
    return { message: `${body}\n\n${buildTrailers(identity)}\n`, appended: true, problems: [] };
  }
  const validation = validateCommitMessage(message, identity);
  return { message, appended: false, problems: validation.issues };
}

export function formatSessionLine(identity: AgentIdentity, branch: string, sha: string, evidence?: SessionEvidence): string {
  const extra: string[] = [];
  if (evidence?.bundleId) extra.push(evidence.bundleId);
  if (evidence?.locale) extra.push(evidence.locale);
  const suffix = extra.length ? ` (${extra.join(', ')})` : '';
  const shortSha = sha ? sha.slice(0, 8) : '无提交';
  const software = identity.clientVersion ? `${identity.client} ${identity.clientVersion}` : identity.client;
  return `执行会话：${software}${suffix} / ${identity.model} / ${identity.sessionShort} · ${branch} @ ${shortSha}`;
}

/* ------------------------------ Git / 文件层 ------------------------------ */

export interface GitResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

export function runGit(args: string[], cwd: string): GitResult {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export function worktreeInfo(cwd: string): { repoRoot: string; gitDir: string } | null {
  const top = runGit(['rev-parse', '--show-toplevel'], cwd);
  if (top.status !== 0) return null;
  const dir = runGit(['rev-parse', '--absolute-git-dir'], cwd);
  if (dir.status !== 0) return null;
  return { repoRoot: top.stdout.trim(), gitDir: dir.stdout.trim() };
}

export function currentBranch(cwd: string): string | null {
  const r = runGit(['symbolic-ref', '--short', '-q', 'HEAD'], cwd);
  return r.status === 0 ? r.stdout.trim() : null;
}

export function headSha(cwd: string): string | null {
  const r = runGit(['rev-parse', '--verify', 'HEAD'], cwd);
  return r.status === 0 ? r.stdout.trim() : null;
}

export function isAncestor(cwd: string, base: string, head: string): boolean {
  return runGit(['merge-base', '--is-ancestor', base, head], cwd).status === 0;
}

export function collectCommits(cwd: string, revisions: string | string[]): { commits: CommitInfo[]; error?: string } {
  const revs = Array.isArray(revisions) ? revisions : [revisions];
  const r = spawnSync('git', ['log', '-z', '--format=%H%x1f%P%x1f%B', ...revs], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return { commits: [], error: (r.stderr ?? '').trim() || `git log ${revs.join(' ')} 失败` };
  const raw = r.stdout ?? '';
  const commits: CommitInfo[] = [];
  for (const chunk of raw.split('\0')) {
    const trimmed = chunk.replace(/^\n+/, '');
    if (!trimmed.trim()) continue;
    const sep = trimmed.indexOf('\x1f');
    if (sep < 0) continue;
    const sha = trimmed.slice(0, sep).trim();
    const rest = trimmed.slice(sep + 1);
    const sep2 = rest.indexOf('\x1f');
    if (sep2 < 0) continue;
    const parents = rest.slice(0, sep2).trim().split(/\s+/).filter(Boolean);
    commits.push({ sha, parents, message: rest.slice(sep2 + 1) });
  }
  return { commits };
}

/**
 * 本分支「自有提交」的范围。
 *
 * 基线是建分支那一刻的 main 快照，但执行会话后续会把更新的 main 合并进来；
 * 此时 `baseline..HEAD` 会把 main 上其他人的提交也当成「本会话提交」，
 * 会话身份门禁于是恒红（那些提交的身份本来就不属于本会话）。
 * 因此显式排除已在上游可达的提交：只校验本会话自己写的那几个。
 */
export function ownCommitRange(cwd: string, baselineSha: string): string[] {
  const revisions = [`${baselineSha}..HEAD`];
  // 注意：`--not` 必须是独立参数，拼进 revision 字符串会被 git 当成一个改名解析而报错
  if (runGit(['rev-parse', '--verify', '--quiet', 'origin/main'], cwd).status === 0) revisions.push('--not', 'origin/main');
  return revisions;
}

export function manifestFile(gitDir: string): string {
  return path.join(gitDir, 'kaiwu-session.json');
}

export function loadManifest(gitDir: string): { manifest: SessionManifest | null; problems: string[] } {
  const file = manifestFile(gitDir);
  if (!fs.existsSync(file)) return { manifest: null, problems: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  } catch (error) {
    return { manifest: null, problems: [`会话清单无法解析：${error instanceof Error ? error.message : String(error)}`] };
  }
  const problems: string[] = [];
  if (typeof raw !== 'object' || raw === null) return { manifest: null, problems: ['会话清单不是对象'] };
  const obj = raw as Record<string, unknown>;
  if (obj.schema !== SESSION_SCHEMA) problems.push(`会话清单 schema 应为 ${SESSION_SCHEMA}`);
  const identity = obj.identity as Record<string, unknown> | undefined;
  if (!identity || typeof identity !== 'object') problems.push('会话清单缺少 identity');
  else {
    for (const key of ['client', 'model', 'sessionShort'] as const) {
      if (typeof identity[key] !== 'string' || !(identity[key] as string).trim()) problems.push(`会话清单 identity.${key} 非法`);
    }
    if (identity.clientVersion !== undefined && (typeof identity.clientVersion !== 'string' || !VERSION_RE.test(identity.clientVersion))) {
      problems.push('会话清单 identity.clientVersion 非法');
    }
  }
  if (typeof obj.branch !== 'string' || !obj.branch.trim()) problems.push('会话清单缺少 branch');
  if (typeof obj.baselineSha !== 'string' || !/^[0-9a-f]{7,64}$/.test(obj.baselineSha)) problems.push('会话清单 baselineSha 非法');
  if (typeof obj.createdAt !== 'string' || Number.isNaN(Date.parse(obj.createdAt))) problems.push('会话清单 createdAt 非法');
  if (problems.length) return { manifest: null, problems };
  return { manifest: raw as SessionManifest, problems: [] };
}

export function writeManifest(gitDir: string, manifest: SessionManifest): void {
  fs.writeFileSync(manifestFile(gitDir), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

/* ------------------------------ 检查逻辑 ------------------------------ */

export function checkLocal(cwd: string): CheckOutcome {
  const info = worktreeInfo(cwd);
  if (!info) return { ok: true, mode: 'skipped', issues: [], notes: ['非 git 仓库，跳过会话身份检查'] };
  const branch = currentBranch(cwd);
  if (!branch) return { ok: true, mode: 'skipped', issues: [], notes: ['detached HEAD，跳过会话身份检查'] };
  const loaded = loadManifest(info.gitDir);
  if (loaded.problems.length) return { ok: false, mode: 'failed', issues: loaded.problems, notes: [] };
  const manifest = loaded.manifest;
  if (!manifest) {
    return {
      ok: true,
      mode: 'skipped',
      issues: [],
      notes: [`未登记会话身份（${branch}）：skip；新会话请用 node kaiwu.ts worktree new 或 node kaiwu.ts session init`],
    };
  }
  const issues: string[] = [];
  if (manifest.branch !== branch) issues.push(`分支名与会话清单不一致：当前 ${branch}，清单 ${manifest.branch}`);
  if (!parseBranchName(branch)) issues.push(`当前分支名不符合会话命名规范：${branch}`);
  const parsed = parseBranchName(manifest.branch);
  if (!parsed) issues.push(`清单中的分支名不符合会话命名规范：${manifest.branch}`);
  else if (parsed.client !== manifest.identity.client || parsed.model !== manifest.identity.model || parsed.sessionShort !== manifest.identity.sessionShort) {
    issues.push('分支名中的 client/model/session 与清单 identity 不一致');
  }
  const head = headSha(cwd);
  if (!head) issues.push('当前分支尚无提交，无法校验会话身份');
  else if (!isAncestor(cwd, manifest.baselineSha, 'HEAD')) {
    issues.push(`基线提交 ${manifest.baselineSha.slice(0, 8)} 不在当前历史中（分支可能被 rebase/amend）；请重新运行 node kaiwu.ts session init 更新基线`);
  } else {
    const { commits, error } = collectCommits(cwd, ownCommitRange(cwd, manifest.baselineSha));
    if (error) issues.push(`读取提交范围失败：${error}`);
    for (const commit of commits) {
      /* 合并提交由集成者/托管平台生成，不承载单个会话身份，跳过 trailer 校验 */
      if (commit.parents.length > 1) continue;
      const checked = validateCommitMessage(commit.message, manifest.identity);
      for (const issue of checked.issues) issues.push(`提交 ${commit.sha.slice(0, 8)}：${issue}`);
    }
  }
  const line = formatSessionLine(manifest.identity, branch, head ?? '', manifest.evidence);
  if (issues.length) return { ok: false, mode: 'failed', issues, notes: [line] };
  return { ok: true, mode: 'verified', issues: [], notes: [], line };
}

export interface CiCheckInput {
  cwd: string;
  branch: string;
  baseRef: string;
  strict: boolean;
}

export function checkCi(input: CiCheckInput): CheckOutcome {
  const branch = input.branch.trim();
  if (!branch) return { ok: true, mode: 'skipped', issues: [], notes: ['未提供 PR 分支名，跳过会话身份检查'] };
  const range = `${input.baseRef}..HEAD`;
  const { commits, error } = collectCommits(input.cwd, range);
  if (error) return { ok: false, mode: 'failed', issues: [`读取 ${range} 提交失败：${error}`], notes: [] };
  const parts = parseBranchName(branch);
  if (!parts) {
    const offending = commits.filter((c) => AGENT_ANY_RE.test(c.message)).map((c) => c.sha.slice(0, 8));
    if (offending.length) {
      return {
        ok: false,
        mode: 'failed',
        issues: [`分支名 ${branch} 不符合会话命名规范，但提交 ${offending.join('、')} 携带 Agent-* trailer`],
        notes: [],
      };
    }
    if (input.strict) {
      return { ok: false, mode: 'failed', issues: [`分支名不符合会话命名规范：${branch}（严格模式要求 <type>/<topic>--<client>_<model>--<YYYYMMDD>-<sid6>）`], notes: [] };
    }
    return {
      ok: true,
      mode: 'legacy-warning',
      issues: [],
      notes: [`历史分支未启用会话身份（过渡模式放行，正式要求见 KAIWU_IDENTITY_STRICT=1）：${branch}`],
    };
  }
  const issues: string[] = [];
  const versions = new Set<string>();
  const merges: string[] = [];
  for (const commit of commits) {
    /* GitHub 等托管平台在 PR 上会生成「合并到 base」的合并提交，它不携带会话身份；
       身份校验只针对会话自己的普通提交，否则任何规范分支 PR 都会恒红。 */
    if (commit.parents.length > 1) {
      merges.push(commit.sha.slice(0, 8));
      continue;
    }
    const checked = validateCommitMessage(commit.message, { client: parts.client, model: parts.model, sessionShort: parts.sessionShort });
    for (const issue of checked.issues) issues.push(`提交 ${commit.sha.slice(0, 8)}：${issue}`);
    if (checked.clientVersion !== undefined) versions.add(checked.clientVersion);
  }
  if (versions.size > 1) issues.push(`同一分支提交间的软件版本不一致：${[...versions].join(' / ')}`);
  const line = `PR 分支：${branch} · ${parts.client} / ${parts.model} / ${parts.sessionShort}（提交 ${commits.length} 个${merges.length ? `，跳过合并提交 ${merges.join('、')}` : ''}）`;
  if (issues.length) return { ok: false, mode: 'failed', issues, notes: [line] };
  return { ok: true, mode: 'verified', issues: [], notes: merges.length ? [`跳过合并提交（无会话身份）：${merges.join('、')}`] : [], line };
}

/* ------------------------------ 命令实现 ------------------------------ */

export interface InitOptions {
  cwd: string;
  type?: string;
  topic?: string;
  overrides?: IdentityOverrides;
  env?: NodeJS.ProcessEnv;
  now?: Date;
  baseline?: string;
}

export function initSession(options: InitOptions): { manifest: SessionManifest; line: string; renamedFrom?: string; note?: string } {
  const info = worktreeInfo(options.cwd);
  if (!info) throw new Error('当前目录不在 git 仓库内，无法登记会话身份');
  const branch = currentBranch(options.cwd);
  if (!branch) throw new Error('当前为 detached HEAD；请先切到分支或使用 kaiwu.ts worktree new');
  const head = headSha(options.cwd);
  if (!head) throw new Error('当前分支尚无提交，无法登记会话基线');
  const detected = detectIdentity(options.overrides ?? {}, options.env ?? process.env);
  const identity = detected.identity;
  const now = options.now ?? new Date();
  const loaded = loadManifest(info.gitDir);
  if (loaded.problems.length) throw new Error(loaded.problems.join('；'));
  if (loaded.manifest) {
    const existing = loaded.manifest.identity;
    if (existing.client !== identity.client || existing.model !== identity.model || existing.sessionShort !== identity.sessionShort) {
      throw new Error(`该 worktree 已登记其他会话身份（${existing.client}/${existing.model}/${existing.sessionShort}），拒绝覆盖；请换独立 worktree`);
    }
  }

  let targetBranch = branch;
  let renamedFrom: string | undefined;
  const parsed = parseBranchName(branch);
  const parsedMatches = parsed !== null
    && parsed.client === identity.client
    && parsed.model === identity.model
    && parsed.sessionShort === identity.sessionShort;
  if (!parsedMatches) {
    if (!options.type || !options.topic) {
      throw new Error(`当前分支 ${branch} 不符合会话命名规范或与识别到的身份不一致；请提供 --type 与 --topic 让 CLI 生成规范分支名`);
    }
    const next = buildBranchName({
      type: options.type,
      topic: options.topic,
      client: identity.client,
      model: identity.model,
      date: formatDate(now),
      sessionShort: identity.sessionShort,
    });
    const upstream = runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], options.cwd);
    const upstreamName = upstream.status === 0 ? upstream.stdout.trim() : '';
    if (upstreamName && (upstreamName === branch || upstreamName.endsWith(`/${branch}`))) {
      throw new Error(`当前分支已推送并跟踪 ${upstreamName}；拒绝自动改名，请基于新规范重建分支或换 worktree`);
    }
    const renamed = runGit(['branch', '-m', next], options.cwd);
    if (renamed.status !== 0) throw new Error(`分支改名失败：${renamed.stderr.trim()}`);
    // worktree add 从远端引用创建时可能自动跟踪 origin/main 等其它分支；改名后清除，避免后续 push 推到错误远端分支
    if (upstreamName) runGit(['branch', '--unset-upstream'], options.cwd);
    renamedFrom = branch;
    targetBranch = next;
  }

  const baseline = options.baseline ?? head;
  const manifest: SessionManifest = {
    schema: SESSION_SCHEMA,
    identity,
    branch: targetBranch,
    baselineSha: baseline,
    createdAt: loaded.manifest?.createdAt ?? now.toISOString(),
    evidence: detected.evidence,
  };
  writeManifest(info.gitDir, manifest);
  const hooks = runGit(['config', '--get', 'core.hooksPath'], options.cwd);
  const note = hooks.status === 0 && hooks.stdout.trim()
    ? undefined
    : '提示：本仓库未设置 core.hooksPath=.githooks；自动补齐 trailer 依赖该设置，但 kaiwu check 仍会校验 trailer';
  return {
    manifest,
    line: formatSessionLine(identity, targetBranch, head, detected.evidence),
    ...(renamedFrom !== undefined ? { renamedFrom } : {}),
    ...(note !== undefined ? { note } : {}),
  };
}

export interface NewWorktreeOptions {
  cwd: string;
  type: string;
  topic: string;
  overrides?: IdentityOverrides;
  env?: NodeJS.ProcessEnv;
  now?: Date;
  base?: string;
  dir?: string;
}

export function createAgentWorktree(options: NewWorktreeOptions): { branch: string; dir: string; manifest: SessionManifest; line: string } {
  const info = worktreeInfo(options.cwd);
  if (!info) throw new Error('当前目录不在 git 仓库内');
  const detected = detectIdentity(options.overrides ?? {}, options.env ?? process.env);
  const identity = detected.identity;
  const now = options.now ?? new Date();
  const branch = buildBranchName({
    type: options.type,
    topic: options.topic,
    client: identity.client,
    model: identity.model,
    date: formatDate(now),
    sessionShort: identity.sessionShort,
  });
  const baseRef = options.base ?? 'origin/main';
  const baseVerify = runGit(['rev-parse', '--verify', `${baseRef}^{commit}`], options.cwd);
  if (baseVerify.status !== 0) throw new Error(`基线 ${baseRef} 不存在：${baseVerify.stderr.trim()}`);
  const baselineSha = baseVerify.stdout.trim();
  if (runGit(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], info.repoRoot).status === 0) {
    throw new Error(`分支已存在：${branch}`);
  }
  const dir = options.dir ?? path.join(path.dirname(info.repoRoot), `kaiwu-wt-${identity.sessionShort}-${options.topic}`);
  if (fs.existsSync(dir)) throw new Error(`目标目录已存在：${dir}`);
  const added = runGit(['worktree', 'add', '-b', branch, dir, baseRef], info.repoRoot);
  if (added.status !== 0) throw new Error(`创建 worktree 失败：${added.stderr.trim()}`);
  const newInfo = worktreeInfo(dir);
  if (!newInfo) throw new Error('新 worktree 创建后无法解析 gitdir');
  const manifest: SessionManifest = {
    schema: SESSION_SCHEMA,
    identity,
    branch,
    baselineSha,
    createdAt: now.toISOString(),
    evidence: detected.evidence,
  };
  writeManifest(newInfo.gitDir, manifest);
  return { branch, dir, manifest, line: formatSessionLine(identity, branch, baselineSha, detected.evidence) };
}

export function prepareCommitMessage(msgFile: string, cwd: string = process.cwd()): { ok: boolean; message: string; problems: string[]; appended: boolean } {
  const info = worktreeInfo(cwd);
  if (!info) return { ok: true, message: '', problems: [], appended: false };
  const loaded = loadManifest(info.gitDir);
  if (loaded.problems.length) return { ok: false, message: '', problems: loaded.problems, appended: false };
  if (!loaded.manifest) return { ok: true, message: '', problems: [], appended: false };
  const original = fs.readFileSync(msgFile, 'utf8');
  const result = ensureTrailersInMessage(original, loaded.manifest.identity);
  if (result.problems.length) return { ok: false, message: original, problems: result.problems, appended: false };
  if (result.appended) fs.writeFileSync(msgFile, result.message, 'utf8');
  return { ok: true, message: result.message, problems: [], appended: result.appended };
}

/* ------------------------------ CLI ------------------------------ */

function flag(argv: string[], name: string): string | undefined {
  const key = `--${name}`;
  const eq = argv.find((a) => a.startsWith(`${key}=`));
  if (eq) return eq.slice(key.length + 1);
  const index = argv.indexOf(key);
  const next = argv[index + 1];
  return index >= 0 && next !== undefined && !next.startsWith('--') ? next : undefined;
}

function hasFlag(argv: string[], name: string): boolean {
  const key = `--${name}`;
  return argv.includes(key) || argv.some((a) => a.startsWith(`${key}=`));
}

function overridesFrom(argv: string[]): IdentityOverrides {
  const out: IdentityOverrides = {};
  const client = flag(argv, 'client');
  const clientVersion = flag(argv, 'client-version');
  const model = flag(argv, 'model');
  const session = flag(argv, 'session');
  if (client !== undefined) out.client = client;
  if (clientVersion !== undefined) out.clientVersion = clientVersion;
  if (model !== undefined) out.model = model;
  if (session !== undefined) out.session = session;
  return out;
}

function printOutcome(outcome: CheckOutcome): void {
  if (outcome.ok) {
    if (outcome.line) console.log(`✓ 会话身份：${outcome.line}`);
    for (const note of outcome.notes) console.log(`  ${note}`);
    return;
  }
  console.error(`✗ 会话身份检查失败（${outcome.issues.length} 项）：`);
  for (const issue of outcome.issues) console.error(`  - ${issue}`);
  for (const note of outcome.notes) console.error(`  ${note}`);
}

function cliUsage(): void {
  console.log([
    'Kaiwu 会话身份 CLI（由 node kaiwu.ts session / worktree 转发，也可直接调用）',
    '',
    '  node platform/tools/agent-session.ts init [--type <t> --topic <slug>] [--client/--client-version/--model/--session ...]',
    '  node platform/tools/agent-session.ts show',
    '  node platform/tools/agent-session.ts check [--ci] [--strict] [--branch <name>] [--base <ref>]',
    '  node platform/tools/agent-session.ts worktree-new --type <t> --topic <slug> [--base origin/main] [--dir <path>]',
    '  node platform/tools/agent-session.ts hook-prepare-commit <message-file>',
  ].join('\n'));
}

export function cliMain(argv: string[]): number {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    cliUsage();
    return 0;
  }
  try {
    if (command === 'init') {
      const type = flag(rest, 'type');
      const topic = flag(rest, 'topic');
      const result = initSession({
        cwd: process.cwd(),
        overrides: overridesFrom(rest),
        ...(type !== undefined ? { type } : {}),
        ...(topic !== undefined ? { topic } : {}),
      });
      if (result.renamedFrom) console.log(`已按规范重命名分支：${result.renamedFrom} → ${result.manifest.branch}`);
      console.log(result.line);
      if (result.note) console.log(result.note);
      return 0;
    }
    if (command === 'show') {
      const info = worktreeInfo(process.cwd());
      if (!info) throw new Error('当前目录不在 git 仓库内');
      const loaded = loadManifest(info.gitDir);
      if (loaded.problems.length) throw new Error(loaded.problems.join('；'));
      if (!loaded.manifest) throw new Error('当前 worktree 未登记会话身份；请运行 node kaiwu.ts session init 或 worktree new');
      const branch = currentBranch(process.cwd()) ?? '(detached)';
      const sha = headSha(process.cwd()) ?? '';
      console.log(formatSessionLine(loaded.manifest.identity, branch, sha, loaded.manifest.evidence));
      if (branch !== loaded.manifest.branch) {
        console.error(`警告：当前分支 ${branch} 与清单 ${loaded.manifest.branch} 不一致`);
        return 1;
      }
      return 0;
    }
    if (command === 'check') {
      if (hasFlag(rest, 'ci')) {
        const env = process.env;
        const branch = flag(rest, 'branch') ?? env.GITHUB_HEAD_REF ?? '';
        const baseRef = flag(rest, 'base') ?? (env.GITHUB_BASE_REF ? `origin/${env.GITHUB_BASE_REF}` : 'origin/main');
        const strict = hasFlag(rest, 'strict') || env.KAIWU_IDENTITY_STRICT === '1';
        const outcome = checkCi({ cwd: process.cwd(), branch, baseRef, strict });
        printOutcome(outcome);
        return outcome.ok ? 0 : 1;
      }
      const outcome = checkLocal(process.cwd());
      printOutcome(outcome);
      return outcome.ok ? 0 : 1;
    }
    if (command === 'worktree-new') {
      const type = flag(rest, 'type');
      const topic = flag(rest, 'topic');
      if (!type || !topic) throw new Error('用法：worktree-new --type <t> --topic <slug> [--base <ref>] [--dir <path>]');
      const base = flag(rest, 'base');
      const dir = flag(rest, 'dir');
      const result = createAgentWorktree({
        cwd: process.cwd(),
        type,
        topic,
        overrides: overridesFrom(rest),
        ...(base !== undefined ? { base } : {}),
        ...(dir !== undefined ? { dir } : {}),
      });
      console.log(`已创建 worktree：${result.dir}`);
      console.log(result.line);
      return 0;
    }
    if (command === 'hook-prepare-commit') {
      const file = rest[0];
      if (!file) throw new Error('用法：hook-prepare-commit <message-file>');
      const result = prepareCommitMessage(file);
      if (!result.ok) {
        console.error(`✗ 会话身份 trailer 校验失败，拒绝提交：\n  - ${result.problems.join('\n  - ')}`);
        return 1;
      }
      if (result.appended) console.error('已自动补齐会话身份 Agent-* trailer');
      return 0;
    }
    throw new Error(`未知子命令：${command}`);
  } catch (error) {
    console.error(`[kaiwu session] 错误：${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

const entryPath = process.argv[1];
if (entryPath !== undefined && path.resolve(entryPath) === fileURLToPath(import.meta.url)) {
  process.exitCode = cliMain(process.argv.slice(2));
}

export const _internal = { SESSION_SCHEMA, TRAILER_CLIENT, TRAILER_MODEL, TRAILER_SESSION, BRANCH_RE };
