#!/usr/bin/env node
// PR 质量交接检查：验证变更范围、验证证据、风险与回滚；兼容旧归口回执。
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function section(body, headingPattern) {
  const lines = body.split('\n');
  const start = lines.findIndex((line) => headingPattern.test(line.trim()));
  if (start < 0) return '';
  const content = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) break;
    content.push(lines[i]);
  }
  return content.join('\n').trim();
}

export function validateBody(body) {
  const errors = [];
  const hasLegacy = [
    /^-[ \t]*归类[^：:\n]*[：:]/m,
    /^-[ \t]*查承载[^：:\n]*[：:]/m,
    /^-[ \t]*改哪层[^：:\n]*[：:]/m,
    /^-[ \t]*影响哪些投影[^：:\n]*[：:]/m,
  ].every((pattern) => pattern.test(body));

  if (!hasLegacy) {
    const required = [
      ['变更摘要', /^##\s*(变更摘要|目标|已纳入的主要工作)\s*$/],
      ['范围与边界', /^##\s*(范围与边界|本 PR 的性质|验收重点)\s*$/],
      ['验证证据', /^##\s*验证证据\s*$/],
      ['风险与回滚', /^##\s*(风险与回滚|回滚)\s*$/],
    ];
    for (const [label, pattern] of required) {
      if (!body.split('\n').some((line) => pattern.test(line.trim()))) errors.push('缺少章节：' + label);
    }
  }

  const evidence = section(body, /^##\s*验证证据\s*$/);
  const hasEvidence = evidence.split('\n').some((line) => {
    const value = line.trim();
    return value.length > 2 && !/^[-*]\s*$/.test(value) && !/^(待补充|TBD|N\/A)$/i.test(value);
  });
  if (!hasEvidence) errors.push('验证证据章节必须包含具体命令、CI 链接、测试结果或明确的未验证说明');

  const rollback = section(body, /^##\s*(风险与回滚|回滚)\s*$/);
  if (!rollback) errors.push('风险与回滚章节不能为空');

  if (hasLegacy) {
    const card = body.match(/执行卡[：:]\s*S(\d+)/);
    if (card && !body.includes('[card:S' + card[1] + ']')) errors.push('旧格式执行卡标签与卡号不一致');
  }
  return errors;
}

function main() {
  const args = process.argv.slice(2);
  let eventPath = process.env.GITHUB_EVENT_PATH;
  let body = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--event') eventPath = args[++i];
    else if (args[i] === '--body-file') body = readFileSync(args[++i], 'utf8');
  }
  if (body === null) {
    if (!eventPath || !existsSync(eventPath)) {
      console.error('PR 检查：缺少 PR 事件（GITHUB_EVENT_PATH 或 --event/--body-file）');
      process.exit(1);
    }
    const event = JSON.parse(readFileSync(eventPath, 'utf8'));
    body = event.pull_request?.body ?? '';
  }
  const errors = validateBody(body);
  if (errors.length) {
    console.error('PR 变更说明未通过：');
    for (const error of errors) console.error(' - ' + error);
    process.exit(1);
  }
  console.log('PR 变更说明通过：变更范围、验证证据、风险与回滚均已提供。');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
