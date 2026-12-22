#!/usr/bin/env node
// 检查PR回执.mjs — R-GOV-13 交接端机器校验：PR 描述必须有非空归口回执四项＋卡号与提交标签一致。
// 用法：默认读 GITHUB_EVENT_PATH（GitHub Actions pull_request 事件）；本地自测 --event <event.json> 或 --body-file <body.md>。
import { readFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
let eventPath = process.env.GITHUB_EVENT_PATH;
let body = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--event') eventPath = args[++i];
  else if (args[i] === '--body-file') body = readFileSync(args[++i], 'utf8');
}
if (body === null) {
  if (!eventPath || !existsSync(eventPath)) {
    console.error('检查PR回执：缺少 PR 事件（GITHUB_EVENT_PATH 或 --event/--body-file）');
    process.exit(1);
  }
  const ev = JSON.parse(readFileSync(eventPath, 'utf8'));
  body = (ev.pull_request && ev.pull_request.body) || '';
}

const errs = [];
const fields = [
  ['归类', /^-[ \t]*归类[^：:\n]*[：:][ \t]*(.*)$/m],
  ['查承载', /^-[ \t]*查承载[^：:\n]*[：:][ \t]*(.*)$/m],
  ['改哪层与为什么', /^-[ \t]*改哪层[^：:\n]*[：:][ \t]*(.*)$/m],
  ['影响投影与不做范围', /^-[ \t]*影响哪些投影[^：:\n]*[：:][ \t]*(.*)$/m],
];
for (const [label, re] of fields) {
  const m = body.match(re);
  const val = (m ? m[1] : '').trim();
  if (!val || /^<.*>$/.test(val) || /^（.*）$/.test(val)) errs.push(`归口回执项缺失或为空：${label}`);
}

const card = body.match(/执行卡[：:]\s*S(\d+)/);
if (!card) {
  errs.push('执行卡号缺失（写成“执行卡：S10”这样的数字卡号）');
} else if (!body.includes(`[card:S${card[1]}]`)) {
  errs.push(`PR 描述缺与卡号一致的提交标签：[card:S${card[1]}]`);
}

const evSection = /^##\s*验证证据.*$/m.test(body)
  ? body.split(/^##\s*验证证据.*$/m)[1].split(/^##\s/m)[0]
  : '';
const evLines = evSection.split('\n').map((s) => s.trim()).filter((s) => s && s !== '-' && !/^-\s*$/.test(s));
if (!evLines.length) errs.push('验证证据段缺失或为空');

if (errs.length) {
  console.error('✗ PR 交接回执未通过：');
  for (const e of errs) console.error(' - ' + e);
  process.exit(1);
}
console.log(`PR 交接回执通过：归口四项非空，卡号 S${card[1]} 与 [card:S${card[1]}] 一致，验证证据在位`);