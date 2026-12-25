#!/usr/bin/env node
// 最小集中式开发工作区 CLI（零依赖）。
// 只登记路径与启动命令：不拥有产品源码、不改 Git 远端、不删产品、不成为产品运行时依赖。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONFIG = path.join(HERE, 'workspace.config.json');
const SCHEMA = 'kaiwu.workspace-config/1';
const ID_RE = /^[a-zA-Z0-9._/-]+$/;
const SECRET_RE = /(ghp_|github_pat_|AKIA|LTAI|-----BEGIN.*PRIVATE KEY-----|password\s*=|token\s*=)/i;

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return ['配置必须是 JSON 对象'];
  if (cfg.schema !== SCHEMA) errors.push(`schema 必须是 ${SCHEMA}`);
  if (cfg.current !== undefined && typeof cfg.current !== 'string') errors.push('current 必须是字符串');
  if (!Array.isArray(cfg.repositories) || !cfg.repositories.length) errors.push('repositories 必须是非空数组');
  const ids = new Set();
  for (const [i, r] of (cfg.repositories || []).entries()) {
    const tag = `repositories[${i}]`;
    if (!r || typeof r !== 'object') { errors.push(`${tag} 必须是对象`); continue; }
    if (typeof r.id !== 'string' || !ID_RE.test(r.id)) errors.push(`${tag}.id 不合规`);
    else if (ids.has(r.id)) errors.push(`id 重复：${r.id}`);
    else ids.add(r.id);
    if (r.kind !== 'platform' && r.kind !== 'product') errors.push(`${tag}.kind 必须是 platform 或 product`);
    if (typeof r.path !== 'string' || !r.path.trim()) errors.push(`${tag}.path 必填`);
    if (r.start !== undefined && (typeof r.start !== 'string' || !r.start.trim())) errors.push(`${tag}.start 必须是非空字符串`);
  }
  if (cfg.current !== undefined && !ids.has(cfg.current)) errors.push(`current 指向未登记仓库：${cfg.current}`);
  const raw = JSON.stringify(cfg);
  if (SECRET_RE.test(raw)) errors.push('配置中疑似包含凭证，拒绝加载');
  return errors;
}

export function loadConfig(configPath) {
  const abs = path.resolve(configPath);
  if (!fs.existsSync(abs)) throw new Error(`工作区配置不存在：${abs}（可复制 workspace.config.example.json 后修改）`);
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(abs, 'utf8')); }
  catch (e) { throw new Error(`配置不是合法 JSON：${abs}（${e.message}）`); }
  const errors = validateConfig(cfg);
  if (errors.length) throw new Error(errors.map((e) => `- ${e}`).join('\n'));
  return { cfg, configPath: abs };
}

export function saveConfig(configPath, cfg) {
  const errors = validateConfig(cfg);
  if (errors.length) throw new Error(errors.join('\n'));
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}

export function repoPath(configPath, repo) {
  return path.isAbsolute(repo.path) ? repo.path : path.resolve(path.dirname(configPath), repo.path);
}

export function findRepo(cfg, id) {
  return cfg.repositories.find((r) => r.id === id);
}

export function gitInfo(dir) {
  if (!fs.existsSync(dir)) return { exists: false, git: false, branch: '-', dirty: '-', changes: [] };
  const inside = spawnSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  const branch = spawnSync('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' });
  const status = spawnSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' });
  const git = inside.status === 0 && inside.stdout.trim() === 'true' && status.status === 0;
  const changes = git ? status.stdout.split('\n').filter(Boolean) : [];
  return {
    exists: true,
    git,
    branch: git ? (branch.status === 0 ? branch.stdout.trim() : '(unborn)') : '-',
    dirty: changes.length ? `${changes.length} 项变更` : 'clean',
    changes,
  };
}

function parseArgs(argv) {
  const opts = { config: DEFAULT_CONFIG, duration: null };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') opts.config = argv[++i];
    else if (a.startsWith('--config=')) opts.config = a.slice('--config='.length);
    else if (a === '--duration') opts.duration = Number(argv[++i]);
    else if (a.startsWith('--duration=')) opts.duration = Number(a.slice('--duration='.length));
    else pos.push(a);
  }
  return { opts, pos };
}

export function cmdList(configPath, cfg) {
  console.log(`工作区：${configPath}`);
  console.log(`当前项目：${cfg.current || '(未指定)'}`);
  for (const r of cfg.repositories) {
    const abs = repoPath(configPath, r);
    const mark = r.id === cfg.current ? '*' : ' ';
    console.log(`${mark} ${r.id}  [${r.kind}]  ${abs}${fs.existsSync(abs) ? '' : '  (缺失)'}`);
  }
  return 0;
}

export function cmdStatus(configPath, cfg) {
  for (const r of cfg.repositories) {
    const abs = repoPath(configPath, r);
    const info = gitInfo(abs);
    const mark = r.id === cfg.current ? '*' : ' ';
    if (!info.exists) console.log(`${mark} ${r.id}: 路径不存在 (${abs})`);
    else if (!info.git) console.log(`${mark} ${r.id}: 非 Git 仓库 (${abs})`);
    else console.log(`${mark} ${r.id}: ${info.branch} · ${info.dirty}`);
  }
  return 0;
}

export function cmdUse(configPath, cfg, id) {
  if (!findRepo(cfg, id)) { console.error(`未登记的仓库：${id}`); return 1; }
  const next = { ...cfg, current: id };
  saveConfig(configPath, next);
  console.log(`当前项目已设为 ${id}（仅更新工作区配置，未触碰产品仓库）`);
  return 0;
}

export function cmdAdd(configPath, cfg, id, rawPath, kind = 'product', start = '') {
  if (!ID_RE.test(id)) { console.error(`id 不合规：${id}`); return 1; }
  if (findRepo(cfg, id)) { console.error(`id 已登记：${id}`); return 1; }
  const abs = path.isAbsolute(rawPath) ? rawPath : path.resolve(process.cwd(), rawPath);
  if (!fs.existsSync(abs)) { console.error(`路径不存在：${abs}`); return 1; }
  if (!gitInfo(abs).git) { console.error(`不是独立 Git 仓库：${abs}`); return 1; }
  const entry = { id, kind, path: abs };
  if (start) entry.start = start;
  const next = { ...cfg, repositories: [...cfg.repositories, entry] };
  saveConfig(configPath, next);
  console.log(`已登记 ${id} → ${abs}（只写配置，未改动 Git 远端或产品源码）`);
  return 0;
}

export function cmdRemove(configPath, cfg, id) {
  const repo = findRepo(cfg, id);
  if (!repo) { console.error(`未登记的仓库：${id}`); return 1; }
  const repositories = cfg.repositories.filter((r) => r.id !== id);
  const next = { ...cfg, repositories, current: cfg.current === id ? (repositories[0]?.id || undefined) : cfg.current };
  saveConfig(configPath, next);
  console.log(`已从工作区登记移除 ${id}（磁盘仓库未删除：${repoPath(configPath, repo)}）`);
  return 0;
}

export function launch(repo, abs, duration) {
  const cmd = repo.start;
  if (!cmd) { console.error(`${repo.id} 未配置 start 命令`); return 1; }
  const argv = cmd.trim().split(/\s+/);
  console.log(`启动 ${repo.id}：${cmd}  @ ${abs}`);
  const child = spawn(argv[0], argv.slice(1), { cwd: abs, stdio: 'inherit', shell: false });
  let done = false;
  const finish = (code, signal) => {
    if (done) return;
    done = true;
    if (signal) console.log(`\n${repo.id} 已停止（${signal}）`);
    else console.log(`\n${repo.id} 退出码 ${code}`);
  };
  if (duration && Number.isFinite(duration) && duration > 0) {
    setTimeout(() => {
      if (done) return;
      console.log(`\n--duration=${duration}ms 到期，停止 ${repo.id}`);
      child.kill('SIGTERM');
    }, duration).unref();
  }
  const onSig = () => child.kill('SIGTERM');
  process.on('SIGINT', onSig);
  process.on('SIGTERM', onSig);
  return new Promise((resolve) => child.on('exit', (code, signal) => { finish(code, signal); resolve(signal ? 0 : code); }));
}

export async function cmdStart(configPath, cfg, id, duration) {
  const repo = findRepo(cfg, id || cfg.current);
  if (!repo) { console.error(`未登记的仓库：${id || cfg.current}`); return 1; }
  const abs = repoPath(configPath, repo);
  if (!fs.existsSync(abs)) { console.error(`路径不存在：${abs}`); return 1; }
  return launch(repo, abs, duration);
}

export function cmdPlatform(configPath, cfg, start, duration) {
  const platform = cfg.repositories.find((r) => r.kind === 'platform');
  if (!platform) { console.error('工作区未登记 platform 仓库'); return 1; }
  const abs = repoPath(configPath, platform);
  if (start) return cmdStart(configPath, cfg, platform.id, duration);
  console.log(`平台入口：${platform.id} @ ${abs}`);
  console.log(`默认验证命令：${platform.start || 'node kaiwu.mjs check'}（在平台目录中执行）`);
  console.log(`进入平台开发：cd ${abs}`);
  return 0;
}

export function help() {
  console.log(`用法：node workspace.mjs <command> [args] [--config <path>] [--duration <ms>]

  list               列出登记仓库与当前项目
  status             显示各仓库 Git 分支与状态
  use <id>           指定当前项目（只写工作区配置）
  start [id]         启动项目（--duration 到期自动停止，便于自动化验证）
  add <id> <path>    登记已有独立 Git 仓库 [--kind platform|product] [--start "命令"]
  remove <id>        只从工作区登记中移除，不删除仓库
  platform           显示平台开发入口（--start 可启动平台）

配置契约：${SCHEMA}，示例见 workspace.config.example.json。`);
  return 0;
}

export async function main(argv = process.argv.slice(2)) {
  const { opts, pos } = parseArgs(argv);
  const [cmd, ...args] = pos;
  if (!cmd || cmd === 'help' || cmd === '--help') return help();
  const needsConfig = !['help'].includes(cmd);
  const loaded = needsConfig ? loadConfig(opts.config) : null;
  switch (cmd) {
    case 'list': return cmdList(loaded.configPath, loaded.cfg);
    case 'status': return cmdStatus(loaded.configPath, loaded.cfg);
    case 'use': return cmdUse(loaded.configPath, loaded.cfg, args[0]);
    case 'add': {
      const kindIdx = args.indexOf('--kind');
      const startIdx = args.indexOf('--start');
      const kind = kindIdx >= 0 ? args[kindIdx + 1] : 'product';
      const start = startIdx >= 0 ? args[startIdx + 1] : '';
      const skip = new Set([kindIdx, kindIdx + 1, startIdx, startIdx + 1].filter((i) => i >= 0));
      const positional = args.filter((_, i) => !skip.has(i));
      return cmdAdd(loaded.configPath, loaded.cfg, positional[0], positional[1], kind, start);
    }
    case 'remove': return cmdRemove(loaded.configPath, loaded.cfg, args[0]);
    case 'start': return cmdStart(loaded.configPath, loaded.cfg, args[0], opts.duration);
    case 'platform': return cmdPlatform(loaded.configPath, loaded.cfg, args.includes('--start'), opts.duration);
    default:
      console.error(`未知命令：${cmd}`);
      help();
      return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
