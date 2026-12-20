// 检查提交标签.mjs — R-CN-21 变更分级标签机器兜底
// 本地：证明 commit-msg 钩子在位、可执行、hooksPath 正确、判定逻辑自测通过；
// CI：另查 HEAD commit message 带 [std]/[card:S<n>]/[emg]（落地的每个提交都走过分级）。
// 口径唯一源：J04_skills/技能/governance-role/SKILL.md §三（ITIL 4 change enablement 三级）。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)); // skeleton/
const REPO = path.resolve(ROOT, '..');
const errs = [];
const hook = path.join(REPO, '.githooks', 'commit-msg');

if (!fs.existsSync(hook)) errs.push('缺 .githooks/commit-msg（R-CN-21）');
else {
  const mode = fs.statSync(hook).mode & 0o111;
  if (!mode) errs.push('.githooks/commit-msg 不可执行（R-CN-21）');
  const txt = fs.readFileSync(hook, 'utf8');
  if (!txt.includes('card:S[0-9]+')) errs.push('commit-msg 钩子缺分级标签判定（R-CN-21）');
  /* hooksPath 是本地克隆安装态（安装钩子.mjs 每克隆一次），CI 干净克隆不设属正常：
     本地查安装态，CI 只查钩子逻辑自测＋HEAD 标签（同"产物可复现跳过 pre-commit"的时机口径）。 */
  if (!process.env.CI) {
    const hp = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: REPO, encoding: 'utf8' });
    if ((hp.stdout || '').trim() !== '.githooks') errs.push('core.hooksPath 未指向 .githooks（钩子不会生效，R-CN-21）');
  }
  /* 自测：有标签过、无标签拒、Merge 豁免 */
  const cases = [['[std] 小改', 0], ['[card:S11] 卡改', 0], ['[emg] 急修', 0], ['无标签提交', 1], ['Merge branch x', 0]];
  for (const [msg, want] of cases) {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-msg-')), 'MSG');
    fs.writeFileSync(f, msg + '\n');
    const r = spawnSync('sh', [hook, f], { encoding: 'utf8' });
    if (r.status !== want) errs.push(`commit-msg 自测不符：「${msg}」期望 ${want} 实得 ${r.status}（R-CN-21）`);
    fs.rmSync(path.dirname(f), { recursive: true, force: true });
  }
}

if (process.env.CI) {
  const head = spawnSync('git', ['log', '-1', '--pretty=%B'], { cwd: REPO, encoding: 'utf8' });
  const msg = head.stdout || '';
  if (!/^Merge /.test(msg) && !/\[(std|card:S[0-9]+|emg)\]/.test(msg)) {
    errs.push('HEAD commit message 缺分级标签（R-CN-21：落地提交必须走过分级）');
  }
}

if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('提交分级标签门禁绿：commit-msg 钩子在位且自测通过' + (process.env.CI ? '，HEAD 带标签' : '（CI 另查 HEAD 标签）'));