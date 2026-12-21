#!/usr/bin/env node
// 开物 · 统一启动入口（零依赖）
//   node 启动.mjs            开发入口：自动发现 projects/ 全部项目，一个地址同源起页面与 /api
//   node 启动.mjs list       列出项目/模块/页面/入口（人视角的应用地图）
//   node 启动.mjs cockpit    按 shell.config.mjs 的 apps 剖面起（cockpit / lab ...）
//   node 启动.mjs build cockpit | build all   交付构建到 output/<剖面>/
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import config from './shell.config.mjs';
import { createAppHost, discoverProjects, buildDelivery } from './skeleton/C_application/C05_composition_root/src/index.mjs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const cmd = args[0] ?? 'dev';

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
  const configured = Number(process.env.PORT || config.dev.port || 5173);
  if (process.env.PORT) return configured;
  for (let p = configured; p < configured + 20; p++) {
    if (await portAvailable(p, host)) {
      if (p !== configured) console.warn(`! 默认端口 ${configured} 被占用，自动改用 ${p}`);
      return p;
    }
  }
  return configured;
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
  const base = `http://localhost:${config.dev?.port ?? 5173}`;
  for (const p of d.projects) {
    const entry = p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : p.defaultRoute);
    console.log(`  ${p.runtime === 'standalone' ? '独立界面项目' : '壳内项目'}  ${base}${entry}`);
  }
  console.log('验收台也可双击「打开验收台.command」打开（自动启动并打开浏览器）。');
}

async function main() {
  if (cmd === 'list') { printList(); return; }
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
  console.log('  默认管理员：admin / admin123（首次登录后请修改密码）\n');
  if (process.env.KAIWU_OPEN === '1' && process.platform === 'darwin') {
    const first = app.mounted.find((p) => p.runtime === 'standalone' && p.entry);
    const route = first ? first.entry : (app.mounted[0]?.defaultPage?.route ?? '/');
    spawn('open', [`http://localhost:${addr.port}${route}`], { detached: true, stdio: 'ignore' }).unref();
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
