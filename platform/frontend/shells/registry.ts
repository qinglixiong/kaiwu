/**
 * 外壳登记表（单一事实源）：形态（forms）与实现（implementations）的目录约定与不变量。
 *
 * 形态是「页面长什么样」的纯声明，与框架无关；实现是「谁把它跑起来」的代码。
 * 二者只在这里约定归属关系，投影、预览与详情页都从同一份结果取，不各自再算一遍。
 */
import path from 'node:path';

export const SHELLS_DIRNAME = 'shells';
export const SHELL_FORMS_DIRNAME = 'forms';
export const SHELL_IMPLEMENTATIONS_DIRNAME = 'implementations';

/** 形态声明的目录：`shells/forms`。 */
export function shellFormsDir(frontendDir: string): string {
  return path.join(frontendDir, SHELLS_DIRNAME, SHELL_FORMS_DIRNAME);
}

/** 实现包的目录：`shells/implementations`，每个实现一个子目录。 */
export function shellImplementationsDir(frontendDir: string): string {
  return path.join(frontendDir, SHELLS_DIRNAME, SHELL_IMPLEMENTATIONS_DIRNAME);
}

/** 一条形态 → 实现 的归属记录。 */
export interface ShellRegistryEntry {
  readonly form: string;
  readonly implementation: string;
}

/** 登记表问题：形态未认领、认领了不存在的实现、形态重复声明、实现闲置。 */
export interface ShellRegistryIssue {
  readonly form: string;
  readonly reason: 'unclaimed' | 'duplicate' | `unknown-implementation:${string}` | `idle-implementation:${string}`;
}

/**
 * 审计形态与实现的归属关系。
 * 返回空数组即登记表自洽；任何一条形态没写实现、指到不存在的实现，或某个实现没被任何形态使用，都会被报出来。
 */
export function auditShellRegistry(
  forms: readonly ShellRegistryEntry[],
  availableImplementations: readonly string[],
): ShellRegistryIssue[] {
  const issues: ShellRegistryIssue[] = [];
  const known = new Set(availableImplementations);
  const used = new Set<string>();
  const seen = new Set<string>();
  for (const entry of forms) {
    if (seen.has(entry.form)) issues.push({ form: entry.form, reason: 'duplicate' });
    seen.add(entry.form);
    if (!entry.implementation) {
      issues.push({ form: entry.form, reason: 'unclaimed' });
      continue;
    }
    if (!known.has(entry.implementation)) {
      issues.push({ form: entry.form, reason: `unknown-implementation:${entry.implementation}` });
    }
    used.add(entry.implementation);
  }
  for (const id of availableImplementations) {
    if (!used.has(id)) issues.push({ form: '', reason: `idle-implementation:${id}` });
  }
  return issues;
}
