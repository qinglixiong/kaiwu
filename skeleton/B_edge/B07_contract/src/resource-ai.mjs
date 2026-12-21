/**
 * B07 资源契约 · AI 工具定义投影（S27，纯函数）。
 * 工具名只含 [a-z0-9_]；工具执行仍走受控应用入口，权限不由本文件判定。
 */
import { allVerbsOf } from './resource-contract.mjs';

const WRITE_VERBS = new Set(['add', 'update', 'remove', 'restore', 'purge', 'batchUpdate', 'batchRemove', 'import']);

const VERB_TITLE = Object.freeze({
  list: '列表查询', page: '分页查询', info: '详情查询', add: '新增', update: '更新', remove: '删除',
  restore: '恢复', purge: '彻底删除', batchUpdate: '批量更新', batchRemove: '批量删除',
  import: '批量导入', export: '导出',
});

export function aiToolNameOf(contract, verb, namePrefix = '') {
  return `${namePrefix}${contract.name.replace(/-/g, '_')}_${verb}`.toLowerCase();
}

/** 契约 → OpenAI function-calling 工具定义数组；写动作标注 requiresApproval。 */
export function aiToolsFromContract(contract, { namePrefix = '', approvalForWrites = true } = {}) {
  if (!contract || typeof contract.name !== 'string' || !Array.isArray(contract.fields)) throw new TypeError('需要资源契约');
  const workflow = contract.workflow?.actions ?? {};
  const verbs = allVerbsOf(contract).filter((verb) => {
    if (contract.readOnly !== true) return true;
    return !WRITE_VERBS.has(verb) && !workflow[verb];
  });
  return Object.freeze(verbs.map((verb) => {
    const isWorkflow = Boolean(workflow[verb]);
    const write = isWorkflow || WRITE_VERBS.has(verb);
    const desc = isWorkflow
      ? `${contract.title || contract.name} 业务动作「${workflow[verb].title}」：${workflow[verb].from.join('/')} → ${workflow[verb].to}`
      : `${contract.title || contract.name} ${VERB_TITLE[verb] ?? verb}（${verb}）`;
    return Object.freeze({
      name: aiToolNameOf(contract, verb, namePrefix),
      verb,
      requiresApproval: approvalForWrites ? write : false,
      description: desc,
      parameters: {
        type: 'object',
        properties: {
          payload: {
            type: 'object',
            description: `${contract.title || contract.name} ${verb} 动作参数（与 api/${contract.name}/${verb} 请求体一致）`,
          },
        },
        required: ['payload'],
        additionalProperties: false,
      },
    });
  }));
}
