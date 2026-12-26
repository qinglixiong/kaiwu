/**
 * 前端类型声明（纯声明，不产生运行时代码）
 */
import type { Todo } from '../contracts/types.d.ts';

export interface ViewModel {
  readonly title: string;
  readonly todos: readonly Todo[];
  readonly error: string | null;
  readonly maxTitleLength: number;
}
