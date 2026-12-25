#!/usr/bin/env node
// 开物 · 统一启动入口（零依赖）
//   node 启动.mjs            开发入口：自动发现 projects/ 全部项目，一个地址同源起页面与 /api（页面右下角可切换项目）
//   node 启动.mjs public     开发入口 + cpolar 公网 HTTPS 隧道（手机可访问，沿用开物登录）
//   node 启动.mjs open <路径> 复用已运行的默认开发服务打开页面；没有才启动默认 dev 服务（打开验收台走 open /console/）
//   node 启动.mjs list       列出项目/模块/页面/入口（人视角的应用地图）
//   node 启动.mjs new <id> [标题]  仅生成平台内参考/验证样板（非独立商业产品）
//   node 启动.mjs <剖面>      按 shell.config.mjs 的 apps 剖面起（仅交付/调试单剖面用，不作为日常开发入口）
//   node 启动.mjs build cockpit | build all   交付构建到 output/<剖面>/
//   node 启动.mjs new <id> [标题] --template landing|workbench  旧 A10 参考样板模板（不用于新商业产品）
//   node 启动.mjs --help      查看本帮助文案（--help 口径同下）
//
// 【旧关口降级标注 · --help 文案】本入口仅用于本仓开发期聚合预览与验收台，项目独立运行不需要它；
// 项目按 `frontend/backend/contracts` 三目录自带 `build.mjs`/`server.mjs`/`check.mjs` 自包含运行。
// 存量聚合/剖面路径仅供平台内参考样板兼容，不是独立产品运行依赖。新商业产品使用 node kaiwu.mjs product create；架构边界以 ADR-0071 为准。
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import config from './shell.config.mjs';
import { createAppHost, discoverProjects, buildDelivery, scaffoldProject, recordStartMetric } from './archive/legacy-platform/host/C05_composition_root/src/index.mjs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
let args = process.argv.slice(2);
let cmd = args[0] ?? 'dev';
let publicTunnel = args.includes('--public') || args.includes('--cpolar') || process.env.KAIWU_PUBLIC === '1';
if (cmd === 'public') { publicTunnel = true; cmd = 'dev'; args = args.slice(1); }
args = args.filter((a) => a !== '--public' && a !== '--cpolar');

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

/* 默认端口被其它项目/服务占用时，自动顺延到下一个可用端口；显式设置 PORT 时严格按用户指定端口（冲突即报错） */
function portAvailable(port, host) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.unref();
    probe.once('error', () => resolve(false));
    probe.listen({ port, host, exclusive: true }, () => probe.close(() => resolve(true)));
  });
}
async function pickPort(host) {
  const configured = Number(process.env.PORT || config.dev.port || 5180);
  if (process.env.PORT) return configured;
  for (let p = configured; p < configured + 20; p++) {
    if (await portAvailable(p, host)) {
      if (p !== configured) console.warn(`! 默认端口 ${configured} 被占用，自动改用 ${p}`);
      return p;
    }
  }
  return configured;
}

function startPublicTunnel(port) {
  const child = spawn('cpolar', ['http', String(port), '-log', 'stdout'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  let announced = false;
  const scan = (chunk) => {
    if (announced) return;
    output += String(chunk);
    const m = output.match(/Tunnel established at (https?:\/\/[^\s"']+)/) || output.match(/"PublicUrl":"(https?:\/\/[^"]+)"/);
    if (!m) return;
    announced = true;
    console.log(`  公网访问（手机）：${m[1]}`);
    console.log('  公网链接随本次启动有效，关闭服务即断开；业务数据沿用开物账号登录。');
  };
  child.stdout.on('data', scan);
  child.stderr.on('data', scan);
  child.once('error', (e) => {
    console.warn(`  ! 公网隧道启动失败：${e.code === 'ENOENT' ? '未找到 cpolar 命令' : e.message}`);
  });
  child.once('exit', (code) => {
    if (!announced) console.warn(`  ! cpolar 隧道提前退出（退出码 ${code}），请检查 cpolar authtoken 或网络`);
  });
  return child;
}

function openUrl(url) {
  console.log(`  打开：${url}`);
  if (process.env.KAIWU_NO_BROWSER === '1') return;
  if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  else if (process.platform === 'linux') spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

/* 开发只有一个统一服务：默认 dev 剖面（自动发现全部项目、页面内可切换）。
   打开具体页面时先探测本机是否已有该服务；有就复用并把浏览器指过去，没有才启动默认服务，绝不另起单项目进程。 */
async function probeDevServer(port, host) {
  try {
    const r = await fetch(`http://${host}:${port}/healthz`, { signal: AbortSignal.timeout(600) });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || j.ok !== true || j.profile !== 'dev' || !Array.isArray(j.projects)) return null;
    // 仓库身份：只复用同一仓库根启动的统一开发服务，避免同机其它仓/旧路径进程被误认
    if (!j.root || path.resolve(String(j.root)) !== path.resolve(rootDir)) return null;
    return { port, projects: j.projects };
  } catch { return null; }
}
async function findRunningDevServer() {
  const rawHost = process.env.HOST || config.dev.host || '0.0.0.0';
  const host = rawHost === '0.0.0.0' ? '127.0.0.1' : rawHost;
  const base = Number(config.dev.port || 5180);
  for (let p = base; p < base + 20; p++) {
    const hit = await probeDevServer(p, host);
    if (hit) return hit;
  }
  return null;
}

function printList() {
  const d = discoverProjects(path.join(rootDir, 'projects'));
  console.log(`开物 · 项目清单（projects/ 目录即项目，共 ${d.projects.length} 个合规项目）`);
  for (const p of d.projects) {
    console.log(`\n● ${p.title}（${p.id}）`);
    console.log(`  路径：projects/${p.id}`);
    console.log(`  页面：${p.pages.length} 个（${p.pages.filter((x) => !x.hidden).length} 可见）  ${p.runtime === 'standalone' ? '独立界面入口' : '入口'}：${p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : p.defaultRoute)}`);
    console.log('  模块：' + p.modules.map((m) => `${m.section}/${m.id}(${m.pages.length})`).join('  '));
    if (p.description) console.log(`  说明：${p.description}`);
  }
  if (d.skipped.length) {
    console.log('\n跳过目录：');
    for (const s of d.skipped) console.log(`  - projects/${s.dir}：${s.reason}`);
  }
  console.log('\n装配剖面：' + Object.entries(config.apps).map(([k, v]) => `${k}=${v.mount.map((m) => m.project).join('+')}`).join('  '));
  const base = `http://localhost:${config.dev?.port ?? 5180}`;
  for (const p of d.projects) {
    const entry = p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : p.defaultRoute);
    console.log(`  ${p.runtime === 'standalone' ? 'standalone（自带界面）' : 'host（选用通用宿主）'}  ${base}${entry}`);
  }
  console.log('验收台也可双击「打开验收台.command」打开（自动启动并打开浏览器）。');
}

async function main() {
  let openPath = '';
  if (cmd === 'open') {
    const target = args[1] || '/';
    const running = await findRunningDevServer();
    if (running) {
      console.log(`开物 · 复用已运行统一开发服务（端口 ${running.port}，${running.projects.length} 个项目），不另起进程`);
      openUrl(`http://localhost:${running.port}${target}`);
      return;
    }
    cmd = 'dev';
    openPath = target;
    process.env.KAIWU_OPEN = '1';
  }
  if (cmd === 'list') { printList(); return; }
  if (cmd === 'new') {
    const { runNewCommand } = await import('./archive/legacy-platform/quality/J06_scripts/脚本/新建项目.mjs');
    const { scaffoldProjectFromTemplate, listTemplates } = await import('./archive/legacy-platform/design-system/A10_design_system/templates/scaffold.mjs');
    return runNewCommand({ args: args.slice(1), rootDir, defaultRoot: rootDir, scaffoldProjectFromTemplate, listTemplates, spawnSync, nodeBin: process.execPath, path, platformDir: path.join(rootDir, 'platform') });
  }
  if (cmd === 'build') {
    const target = args[1];
    const entries = target === 'all' ? Object.keys(config.apps) : [target];
    if (!target) throw new Error('用法：node 启动.mjs build <cockpit|lab|all>');
    for (const entry of entries) {
      const r = buildDelivery({ rootDir, config, entry });
      console.log(`已构建 output/${r.entry}/（挂载项目：${r.projects.join('、')}）→ cd output/${r.entry} && node server.mjs`);
    }
    return;
  }
  const profileName = cmd === 'dev' ? 'dev' : cmd;
  const host = process.env.HOST || config.dev.host || '0.0.0.0';
  const port = await pickPort(host);
  const app = await createAppHost({ rootDir, config, profileName, host, port });
  const addr = await app.listen();
  const mountedNames = app.mounted.map((p) => `${p.title}(${p.id})`).join('、');
  console.log(`\n开物 · 统一入口已启动（剖面：${app.profile.profileName}）`);
  console.log(`  挂载项目：${mountedNames}`);
  console.log(`  本机访问：http://localhost:${addr.port}`);
  if (host === '0.0.0.0') for (const ip of lanAddresses()) console.log(`  局域网（手机）：http://${ip}:${addr.port}`);
  for (const p of app.mounted) {
    if (p.runtime === 'standalone' && p.entry) console.log(`  ${p.title}：http://localhost:${addr.port}${p.entry}`);
  }
  if (app.initialAdminPassword) console.log(`  首次启动管理员账号：admin / ${app.initialAdminPassword}（仅本次输出；首次登录后须修改密码）\n`);
  else console.log('  管理员账号：admin（初始密码见首次启动输出；首次登录后须修改密码）\n');
  if (publicTunnel) {
    const tunnel = startPublicTunnel(addr.port);
    const stopTunnel = () => { try { tunnel.kill('SIGTERM'); } catch { /* 进程可能已退出 */ } };
    process.once('SIGINT', () => { stopTunnel(); process.exit(0); });
    process.once('SIGTERM', () => { stopTunnel(); process.exit(0); });
    process.once('exit', stopTunnel);
  }
  if (process.env.KAIWU_OPEN === '1') {
    const first = app.mounted.find((p) => p.runtime === 'standalone' && p.entry);
    const route = openPath || process.env.KAIWU_OPEN_PATH || (first ? first.entry : (app.mounted[0]?.defaultPage?.route ?? '/'));
    openUrl(`http://localhost:${addr.port}${route}`);
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
