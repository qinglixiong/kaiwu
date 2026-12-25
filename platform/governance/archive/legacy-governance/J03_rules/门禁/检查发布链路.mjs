#!/usr/bin/env node
// 仓库入口与发布退役边界（ADR-0066 采纳 A 方向后由原「派生项目发布链路闭环」改写）
//   1) 单入口：开发统一默认 dev 服务，验收台只经 启动.mjs open /console/（复用已在跑的同仓服务）
//   2) 启动器身份：/healthz 返回 root，open 只复用同仓 profile:dev，不重复起进程
//   3) 发布已退役：CI 工作流不得再上传热铁盒、不得引用发布密钥；本机钩子不得自动发布
//   4) 独立仓边界：根 AGENTS.md 声明、无 AGENTS/ 控制面目录、.gitignore 忽略 .workbuddy/、dev 端口 5180
//   5) 项目自持：projects/console 是可独立 build/server/check 的三目录应用（验收台界面由项目自己提供）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const repo = path.resolve(root, '..');
const errors = [];
const readRepo = (rel) => {
  const p = path.join(repo, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
};

/* 1) 单入口：打开验收台.command 只走统一启动器，不再调用任何派生产物构建 */
const command = readRepo('打开验收台.command');
if (!command) errors.push('缺少根目录 打开验收台.command');
else {
  if (!/启动\.mjs\s+open\s+\/console\//.test(command)) errors.push('打开验收台.command 必须走统一启动器 open /console/：复用已运行的默认开发服务（全部项目可切换），没有才启动默认 dev 服务');
  if (/启动\.mjs\s+console/.test(command)) errors.push('打开验收台.command 不得再起 console 单剖面独立进程：开发统一走默认 dev 服务（自动发现全部项目、页面内可切换）');
  if (/本地预览\.mjs/.test(command)) errors.push('打开验收台.command 不应再引用已下线的本地预览脚本');
  if (/derived-project/.test(command)) errors.push('打开验收台.command 不得再调用已退役的派生生成器（ADR-0066）');
}

/* 2) 启动器身份 */
const starter = readRepo('启动.mjs');
if (!starter.includes('findRunningDevServer') || !starter.includes('/healthz') || !starter.includes("j.profile !== 'dev'") || !starter.includes('j.root') || !starter.includes('rootDir')) {
  errors.push('启动.mjs 缺少统一开发服务探测/复用逻辑（/healthz profile=dev 且按仓库根识别），打开页面时可能重复起进程、跨仓误复用或落到 console 单剖面');
}
const c05Server = readRepo('platform/host/C05_composition_root/src/app/server.mjs');
if (!c05Server.includes('root: rootDir') || !c05Server.includes("pathname === '/healthz'")) errors.push('C05 /healthz 须返回 root（仓库根），供启动器只复用同仓统一开发服务');

/* 3) 发布已退役：工作流不得再上传；钩子默认不发布 */
const wf = readRepo('.github/workflows/deploy.yml');
if (!wf) errors.push('缺少工作流 .github/workflows/deploy.yml（质量门必跑）');
else {
  if (/retiehe\.com\/cli|--site\s|--outdir\s/.test(wf)) errors.push('工作流仍在向热铁盒上传已退役的派生站点：发布退役后 CI 只跑质量门（ADR-0066）');
  if (/secrets\.RTH_API_KEY/.test(wf)) errors.push('工作流仍引用发布密钥 RTH_API_KEY：发布退役后 CI 不需要上传凭据');
  if (!wf.includes('检查全部.mjs')) errors.push('工作流没有跑质量门（检查全部.mjs）');
}
const post = readRepo('.githooks/post-commit');
if (!post) errors.push('缺少 .githooks/post-commit（无钩子也应显式说明"发布只走 CI"）');
else if (/发布验收台\.mjs|发布预检\.mjs/.test(post)) errors.push('.githooks/post-commit 仍调用已退役的发布脚本（ADR-0066）');

/* 4) 独立仓边界 */
const rootAgents = readRepo('AGENTS.md');
if (!rootAgents) errors.push('缺少根 AGENTS.md：新仓须自带的上下文入口与旧仓边界');
else if (!rootAgents.includes('独立顶层') || !rootAgents.includes('不得读取或依赖')) errors.push('根 AGENTS.md 缺少独立顶层仓边界声明（不得读取或依赖旧仓控制面/记忆/契约）');
if (fs.existsSync(path.join(repo, 'AGENTS'))) errors.push('根目录不得存在 AGENTS/ 控制面目录：通用画像、沟通规范与全部技能统一归平台层工程治理域 platform/governance/');
const ignoreText = readRepo('.gitignore');
if (!ignoreText.includes('.workbuddy/')) errors.push('.gitignore 须忽略 .workbuddy/：本机工具记忆不入库');
const cfgText = readRepo('shell.config.mjs');
if (!/dev:\s*\{[^}]*port:\s*5180\b/s.test(cfgText)) errors.push('shell.config.mjs dev.port 应为独立开发端口 5180（避免与旧 foundation 5173 冲突）');

/* 5) 项目自持：console 是可独立构建/运行的三目录应用 */
for (const rel of ['projects/console/package.json', 'projects/console/build.mjs', 'projects/console/server.mjs', 'projects/console/check.mjs']) {
  if (!readRepo(rel)) errors.push(`projects/console 缺 ${rel}：验收台界面必须由项目自包含提供，不依赖平台生成器`);
}

if (errors.length) {
  console.error('✗ 仓库入口与发布退役边界 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('✓ 仓库入口与发布退役边界：单入口 open /console/ · 启动器同仓探测 · CI 只跑质量门（无上传/无发布密钥）· 独立仓边界在位 · console 三目录自包含');
