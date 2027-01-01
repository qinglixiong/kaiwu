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

/** 登记表问题：形态未认领、认领了不存在的实现、形态重复声明。 */
export interface ShellRegistryIssue {
  readonly form: string;
  readonly reason: 'unclaimed' | 'duplicate' | `unknown-implementation:${string}`;
}

/** 实现位的状态：被形态占用（occupied），或作为并列保留位待用（reserved）。 */
export interface ShellImplementationStatus {
  readonly implementation: string;
  readonly status: 'occupied' | 'reserved';
  readonly forms: readonly string[];
}

/**
 * 审计形态与实现的归属关系。
 * 返回空数组即登记表自洽。没有形态占用的实现不是错误——实现位允许并列留全，
 * 由 `implementationStatusOf` 标成 reserved，选中即报错的口径交给运行期。
 */
export function auditShellRegistry(
  forms: readonly ShellRegistryEntry[],
  availableImplementations: readonly string[],
): ShellRegistryIssue[] {
  const issues: ShellRegistryIssue[] = [];
  const known = new Set(availableImplementations);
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
  }
  return issues;
}

/** 每个实现位当前是被占用还是保留位；形态按名反查，不写死常量。 */
export function implementationStatusOf(
  forms: readonly ShellRegistryEntry[],
  availableImplementations: readonly string[],
): ShellImplementationStatus[] {
  return availableImplementations.map((implementation) => {
    const owned = forms.filter((entry) => entry.implementation === implementation).map((entry) => entry.form);
    return { implementation, status: owned.length > 0 ? 'occupied' : 'reserved', forms: owned } as const;
  });
}
