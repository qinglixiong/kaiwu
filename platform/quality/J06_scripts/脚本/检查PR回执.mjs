#!/usr/bin/env node
// PR 质量交接检查：校验变更说明、验证证据、风险和回滚，不强制执行卡号或人工归口仪式。
// 兼容旧 PR：旧式归口字段 + 执行卡格式在迁移期仍可通过。
import { readFileSync, existsSync } from 'node:fs';

export function validateBody(body) {
  const errors = [];
  const hasLegacy = /^-[ \t]*归类[^：:\n]*[：:]/m.test(body)
    && /^-[ \t]*查承载[^：:\n]*[：:]/m.test(body)
    && /^-[ \t]*改哪层[^：:\n]*[：:]/m.test(body)
    && /^-[ \t]*影响哪些投影[^：:\n]*[：:]/m.test(body);
  const required = [
    ['变更摘要', /^##\s*(变更摘要|目标|已纳入的主要工作)\s*$/m],
    ['范围与边界', /^##\s*(范围与边界|本 PR 的性质|验收重点)\s*$/m],
    ['验证证据', /^##\s*验证证据\s*$/m],
    ['风险与回滚', /^##\s*(风险与回滚|回滚)\s*$/m],
  ];
  for (const [label, re] of required) {
    if (!re.test(body)) errors.push('缺少章节：' + label);
  }
  const evidenceMatch = body.match(/^##\s*验证证据\s*$([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
  const evidence = evidenceMatch?.[1]?.trim() ?? '';
  const hasEvidence = evidence.split('\n').some((line) => {
    const value = line.trim();
    return value.length > 2 && !/^[-*]\s*$/.test(value) && !/^待补充/.test(value);
  });
  if (!hasEvidence) errors.push('验证证据章节必须包含具体命令、CI 链接、测试结果或明确的未验证说明');
  const rollbackMatch = body.match(/^##\s*(风险与回滚|回滚)\s*$([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
  if (!rollbackMatch?.[1] && !rollbackMatch?.[2]?.trim()) errors.push('风险与回滚章节不能为空');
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
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) main();
