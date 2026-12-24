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

export interface ElementLike {
  innerHTML: string;
  addEventListener(type: string, listener: (event: EventLike) => void): void;
}

export interface EventLike {
  target: { value?: string; dataset?: Record<string, string | undefined> } | null;
  preventDefault(): void;
}

export interface ResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

declare global {
  const document: {
    getElementById(id: string): ElementLike | null;
  };
  function fetch(
    input: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<ResponseLike>;
}
