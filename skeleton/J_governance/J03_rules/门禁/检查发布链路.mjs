#!/usr/bin/env node
// 派生项目发布链路闭环（R-GOV-09/10）：构建清单 → 发布预检 → 整目录上传 → 发布后验证 → 发布戳
// 防止任何一环退回「只看 index.html」「删掉分片校验」「文档还写单文件产物」。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // skeleton/
const repo = path.resolve(root, '..');
const errors = [];
const read = (rel) => {
  const p = path.join(root, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
};
const req = (rel, label) => {
  if (!fs.existsSync(path.join(root, rel))) errors.push(`缺少${label}：${rel}`);
  return read(rel);
};

const build = req('I_delivery/I01_build/generators/derived-project/build.mjs', '派生项目构建器');
for (const key of ["schema: 'console-release/2'", 'releaseDigest', 'assets', 'chunks']) {
  if (!build.includes(key)) errors.push(`build.mjs 版本清单缺少 ${key}`);
}

const pre = req('J_governance/J06_scripts/脚本/发布预检.mjs', '发布预检脚本');
for (const key of ['chunks/', 'releaseDigest', 'version.json', '多余旧分片', 'checkHead', 'MAX_UPLOAD_BODY_BYTES', 'measureUpload', '上传请求体', 'oversizedFiles']) {
  if (!pre.includes(key)) errors.push(`发布预检.mjs 缺少关键校验：${key}`);
}

const publish = req('J_governance/J06_scripts/脚本/发布验收台.mjs', '发布验收台脚本');
if (!publish.includes("from './发布预检.mjs'") || !publish.includes('preflight(')) errors.push('发布验收台未调用发布预检');
if (!publish.includes('发布后验证.mjs')) errors.push('发布验收台本地应急通道未调用发布后验证');
if (!publish.includes('releaseDigest')) errors.push('发布验收台去重指纹未覆盖分片（缺 releaseDigest）');

const verify = req('J_governance/J06_scripts/脚本/发布后验证.mjs', '发布后验证脚本');
if (!verify.includes("from './发布预检.mjs'") || !verify.includes('preflight(')) errors.push('发布后验证未使用发布预检清单');
for (const key of ['releaseDigest', 'sha256', 'cache: \'no-store\'', 'chunks/']) {
  if (!verify.includes(key)) errors.push(`发布后验证缺少关键校验：${key}`);
}

/* 单入口：开发统一默认 dev 服务（全项目可切换）；验收台只经启动器 open /console/ 复用/启动该服务，不再有第二个静态预览端口/脚本或 console 单剖面独立进程 */
if (fs.existsSync(path.join(root, 'J_governance/J06_scripts/脚本/本地预览.mjs'))) errors.push('本地预览.mjs 应已下线：验收台只保留统一启动器 open /console/ 单入口');
const command = fs.existsSync(path.join(repo, '打开验收台.command')) ? fs.readFileSync(path.join(repo, '打开验收台.command'), 'utf8') : '';
if (!command) errors.push('缺少根目录 打开验收台.command');
else {
  if (/if\s+\[\s*!\s*-f\s+projects\/console\/out\/index\.html\s*\]/.test(command)) errors.push('打开验收台.command 仍只在缺产物时构建：源码变化后可能预览旧版');
  if (!/node skeleton\/I_delivery\/I01_build\/generators\/derived-project\/build\.mjs/.test(command)) errors.push('打开验收台.command 未调用派生项目 build.mjs');
  if (!/启动\.mjs\s+open\s+\/console\//.test(command)) errors.push('打开验收台.command 必须走统一启动器 open /console/：复用已运行的默认开发服务（全部项目可切换），没有才启动默认 dev 服务，不得另起 console 单剖面进程');
  if (/启动\.mjs\s+console/.test(command)) errors.push('打开验收台.command 不得再起 console 单剖面独立进程：开发统一走默认 dev 服务（自动发现全部项目、页面内可切换）');
  if (/本地预览\.mjs/.test(command)) errors.push('打开验收台.command 不应再引用已下线的本地预览脚本');
}
const starter = fs.existsSync(path.join(repo, '启动.mjs')) ? fs.readFileSync(path.join(repo, '启动.mjs'), 'utf8') : '';
if (!starter.includes('findRunningDevServer') || !starter.includes('/healthz') || !starter.includes("j.profile !== 'dev'") || !starter.includes('j.root') || !starter.includes('rootDir')) errors.push('启动.mjs 缺少统一开发服务探测/复用逻辑（/healthz profile=dev 且按仓库根识别），打开页面时可能重复起进程、跨仓误复用或落到 console 单剖面');

/* 独立仓边界：不嵌套旧仓、不继承旧控制面/记忆；仓库级端口与服务身份隔离 */
const rootAgentsPath = path.join(repo, 'AGENTS.md');
const rootAgentsText = fs.existsSync(rootAgentsPath) ? fs.readFileSync(rootAgentsPath, 'utf8') : '';
if (!rootAgentsText) errors.push('缺少根 AGENTS.md：新仓须自带的上下文入口与旧仓边界');
else if (!rootAgentsText.includes('独立顶层') || !rootAgentsText.includes('不得读取或依赖')) errors.push('根 AGENTS.md 缺少独立顶层仓边界声明（不得读取或依赖旧仓控制面/记忆/契约）');
for (const relSkill of ['AGENTS/技能/user-profile/SKILL.md', 'AGENTS/技能/communication/SKILL.md']) {
  if (!fs.existsSync(path.join(repo, relSkill))) errors.push(`缺少通用技能副本 ${relSkill}：独立仓固定读取路径不能落空`);
}
const ignoreText = fs.existsSync(path.join(repo, '.gitignore')) ? fs.readFileSync(path.join(repo, '.gitignore'), 'utf8') : '';
if (!ignoreText.includes('.workbuddy/')) errors.push('.gitignore 须忽略 .workbuddy/：本机工具记忆不入库');
const cfgText = fs.existsSync(path.join(repo, 'shell.config.mjs')) ? fs.readFileSync(path.join(repo, 'shell.config.mjs'), 'utf8') : '';
if (!/dev:\s*\{[^}]*port:\s*5180\b/s.test(cfgText)) errors.push('shell.config.mjs dev.port 应为独立开发端口 5180（避免与旧 foundation 5173 冲突）');
const c05Server = fs.existsSync(path.join(root, 'C_application/C05_composition_root/src/app/server.mjs')) ? fs.readFileSync(path.join(root, 'C_application/C05_composition_root/src/app/server.mjs'), 'utf8') : '';
if (!c05Server.includes('root: rootDir') || !c05Server.includes("pathname === '/healthz'")) errors.push('C05 /healthz 须返回 root（仓库根），供启动器只复用同仓统一开发服务');

// 统一启动器下由 projects/console 服务同源整目录；必须放行 chunks 与 version/status/publish，否则分片 404
const ps = fs.existsSync(path.join(repo, 'projects/console/server.mjs')) ? fs.readFileSync(path.join(repo, 'projects/console/server.mjs'), 'utf8') : '';
if (!ps.includes('chunks') || !ps.includes('version|status|publish') || !ps.includes("startsWith(CONSOLE_OUT")) errors.push('projects/console/server.mjs 未按整目录发布口径提供 chunks/version/status/publish 且限制越级路径');
if (!ps.includes('LEGACY_PATHS') || !ps.includes("location: '/console/'")) errors.push('projects/console/server.mjs 缺旧 defaultRoute 到 /console/ 的跳转兼容');

const pack = req('J_governance/J06_scripts/脚本/打包验收台.mjs', '打包脚本');
if (!pack.includes('preflight(') || !pack.includes('version.json') || !pack.includes('chunks')) errors.push('打包验收台.mjs 未按预检清单打整目录包');

const wfPath = path.join(repo, '.github/workflows/deploy.yml');
const tplPath = path.join(root, 'I_delivery/I08_pipeline/deploy.workflow.yml');
if (!fs.existsSync(wfPath) || !fs.existsSync(tplPath)) errors.push('缺少根工作流或 I08 模板');
else {
  const wf = fs.readFileSync(wfPath, 'utf8');
  const tpl = fs.readFileSync(tplPath, 'utf8');
  if (wf !== tpl) errors.push('.github/workflows/deploy.yml 与 I08 模板不一致');
  const iBuild = wf.indexOf('derived-project/build.mjs');
  const iPre = wf.indexOf('发布预检.mjs');
  const iDeploy = wf.indexOf('retiehe.com/cli');
  const iVerify = wf.indexOf('发布后验证.mjs');
  if (iPre < 0) errors.push('CI 工作流缺发布预检步骤');
  if (iBuild >= 0 && iPre >= 0 && !(iBuild < iPre)) errors.push('CI 顺序错误：发布预检必须在构建之后');
  if (iDeploy >= 0 && iPre >= 0 && !(iPre < iDeploy)) errors.push('CI 顺序错误：发布预检必须在上传之前');
  if (iDeploy >= 0 && iVerify >= 0 && !(iVerify > iDeploy)) errors.push('CI 顺序错误：发布后验证必须在上传之后');
  if (!wf.includes(`--outdir projects/console/out`)) errors.push('CI 上传目录必须是派生项目整个 out/ 目录（含 chunks/）');
}

const target = req('I_delivery/I05_deploy/targets/static/验收台/清单.yaml', '静态验收台部署清单');
if (!target.includes('chunks/')) errors.push('部署实例清单未写明 chunks/ 同源分片目录');
if (/单文件产物/.test(target)) errors.push('部署实例清单仍写“单文件产物”：与壳+分片事实不符');
if (!/发布预检|整目录/.test(target)) errors.push('部署实例清单未写明整目录发布/发布预检口径');
if (!/releaseDigest/.test(target)) errors.push('部署实例清单未写明发布记录含 releaseDigest');

const repro = req('J_governance/J03_rules/门禁/检查可复现.mjs', '可复现门禁');
if (!/DROP_FILES\s*=\s*new Set\(\[[^\]]*'version\.json'/.test(repro)) errors.push('检查可复现未把 version.json 当运行态剥离');
if (!repro.includes('out/chunks')) errors.push('检查可复现口径未覆盖 out/chunks/*.js');

const std = req('J_governance/J02_docs/分层标准.md', '分层标准');
const j10Line = std.split('\n').find((l) => l.startsWith('| J10 ')) || '';
if (/单文件控制台/.test(j10Line)) errors.push('分层标准 J10 层描述仍写“单文件控制台”：与壳+分片事实不符');
if (!/分片|chunks/.test(j10Line)) errors.push('分层标准 J10 层描述未写明同源分片');

const rules = req('J_governance/J03_rules/规则清单.md', '规则清单');
const gov9 = rules.split('\n').find((l) => l.startsWith('| R-GOV-09 ')) || '';
const gov10 = rules.split('\n').find((l) => l.startsWith('| R-GOV-10 ')) || '';
if (!gov9.includes('releaseDigest') || !gov9.includes('发布预检')) errors.push('R-GOV-09 未写清发布清单 releaseDigest 与发布预检');
if (!gov9.includes('上传预算') && !gov9.includes('请求体')) errors.push('R-GOV-09 未写清整站上传请求体预算门禁');
if (!gov10.includes('分片') || !gov10.includes('整目录')) errors.push('R-GOV-10 未写清整目录/分片发布后验证');
const cn28 = rules.split('\n').find((l) => l.startsWith('| R-CN-28 ')) || '';
if (!cn28.includes('metadataOnly') || !cn28.includes('文档树') || !cn28.includes('正文')) errors.push('R-CN-28 未写清派生站点内容所有权（目录树只做结构映射/文档树拥有 Markdown 正文）');

if (errors.length) {
  console.error('✗ 派生项目发布链路闭环 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('派生站点发布链路闭环：版本清单(releaseDigest) → 发布预检 → 整目录上传 → 发布后验证(分片抽检/全量内容校验) → 发布戳，CI/本地/打包同口径');
