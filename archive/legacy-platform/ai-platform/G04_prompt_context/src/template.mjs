/**
 * G04 提示与上下文层 · 提示词模板渲染（{{var}} 占位符，支持点路径）
 * 权威来源：OpenAI Prompting 指南（把提示当应用代码：命名模块、类型化参数、版本化与测试）；OpenAI Prompt variables（{user_goal} 占位符）。
 */
import { PromptError } from './errors.mjs';

const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;
const VALID_VAR_NAME = /^[A-Za-z0-9_.-]+$/;
const NESTED_PLACEHOLDER = /\{\{[^{}]*\{\{[^{}]*\}\}[^{}]*\}\}/;

function lookup(vars, path) {
  if (Object.prototype.hasOwnProperty.call(vars, path) && vars[path] !== undefined) return vars[path];
  if (!path.includes('.')) return undefined;
  let cur = vars;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** 渲染 {{var}} 占位符；缺失变量抛 VAR_MISSING，非法占位符抛 TEMPLATE_SYNTAX_INVALID。 */
export function renderPromptTemplate(template, vars = {}) {
  if (typeof template !== 'string') throw new PromptError('PROMPT_INVALID', '提示模板必须是字符串');
  if (vars === null || typeof vars !== 'object' || Array.isArray(vars)) {
    throw new PromptError('INVALID_ARGUMENT', '模板变量必须是对象');
  }
  if (NESTED_PLACEHOLDER.test(template)) throw new PromptError('TEMPLATE_SYNTAX_INVALID', '模板存在嵌套占位符');
  for (const match of template.matchAll(PLACEHOLDER)) {
    if (!VALID_VAR_NAME.test(match[1].trim())) throw new PromptError('TEMPLATE_SYNTAX_INVALID', `占位符名称非法：{{${match[1]}}}`);
  }
  return template.replace(PLACEHOLDER, (_m, rawName) => {
    const name = rawName.trim();
    const value = lookup(vars, name);
    if (value === undefined || value === null) throw new PromptError('VAR_MISSING', `提示变量缺失：${name}`, { name });
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  });
}

export const CHAT_ROLES = new Set(['system', 'user', 'assistant']);

/** 校验聊天消息数组：role ∈ system/user/assistant，content 为字符串。 */
export function assertMessages(messages) {
  if (!Array.isArray(messages)) throw new PromptError('MESSAGE_INVALID', 'messages 必须是数组');
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new PromptError('MESSAGE_INVALID', `messages[${i}] 必须是对象`);
    if (!CHAT_ROLES.has(m.role)) throw new PromptError('MESSAGE_INVALID', `messages[${i}].role 不合法：${String(m.role)}`);
    if (typeof m.content !== 'string') throw new PromptError('MESSAGE_INVALID', `messages[${i}].content 必须是字符串`);
  }
  return messages;
}
