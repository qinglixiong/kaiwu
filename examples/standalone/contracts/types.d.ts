/**
 * 独立待办样板 · 共享类型声明（仅声明，无运行时逻辑）
 * 与平台无关；前端与后端各自实现逻辑，不共享代码。
 */

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'BAD_JSON'
  | 'METHOD_NOT_ALLOWED'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export interface Todo {
  id: string;
  title: string;
  completed: boolean;
  createdAt: string;
}

export interface TodoInput {
  title: string;
}

export interface TodoUpdateInput {
  title?: string;
  completed?: boolean;
}

export interface TodoListResponse {
  todos: Todo[];
}

export interface TodoResponse {
  todo: Todo;
}

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
  };
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  todoCount: number;
}
