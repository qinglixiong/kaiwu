/**
 * 后端 HTTP 接口：零外部依赖，仅使用 node:http 与项目内契约声明。
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import todoSchema from '../contracts/todo.schema.json' with { type: 'json' };
import type {
  ApiErrorBody,
  ErrorCode,
  HealthResponse,
  Todo,
  TodoListResponse,
  TodoResponse,
  TodoUpdateInput,
} from '../contracts/types.d.ts';
import type { TodoStore } from './store.ts';
import { createTodo, deleteTodo, listTodos, updateTodo } from './store.ts';

export interface ApiContext {
  store: TodoStore;
  serviceName: string;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

function sendError(res: ServerResponse, status: number, code: string, message: string): boolean {
  const body: ApiErrorBody = { error: { code: code as ErrorCode, message } };
  sendJson(res, status, body);
  return true;
}

async function readJsonBody(req: IncomingMessage, res: ServerResponse): Promise<unknown | undefined> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (chunks.length === 0) {
    sendError(res, 400, ERROR_CODES.VALIDATION_ERROR, '请求体不能为空');
    return undefined;
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    sendError(res, 400, ERROR_CODES.BAD_JSON, '请求体不是合法 JSON');
    return undefined;
  }
}

function validateTitle(value: unknown): string | null {
  const rule = todoSchema.properties.title;
  if (typeof value !== 'string') return 'title 必须是字符串';
  const title = value.trim();
  if (title.length < rule.minLength) return '标题不能为空';
  if (title.length > rule.maxLength) return `标题不能超过 ${rule.maxLength} 字`;
  return null;
}

function validateCreateBody(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return '请求体必须是对象';
  const record = body as Record<string, unknown>;
  if (todoSchema.required.includes('title') && !('title' in record)) return '缺少 title 字段';
  const allowed = Object.keys(todoSchema.properties);
  if (todoSchema.additionalProperties === false && Object.keys(record).some((key) => !allowed.includes(key))) {
    return '包含未声明字段';
  }
  return validateTitle(record.title);
}

function validatePatchBody(body: unknown): { patch?: TodoUpdateInput; problem?: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { problem: '请求体必须是对象' };
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'title' && key !== 'completed') return { problem: `未声明字段：${key}` };
  }
  if ('title' in record) {
    const problem = validateTitle(record.title);
    if (problem) return { problem };
  }
  if ('completed' in record && typeof record.completed !== 'boolean') {
    return { problem: 'completed 必须是布尔值' };
  }
  return { patch: record as TodoUpdateInput };
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;

  const method = req.method ?? 'GET';
  try {
    if (pathname === CONSTANTS.HEALTH_PATH) {
      if (method !== 'GET') return sendError(res, 405, ERROR_CODES.METHOD_NOT_ALLOWED, '仅支持 GET');
      const todos = await listTodos(ctx.store);
      const body: HealthResponse = { status: 'ok', service: ctx.serviceName, todoCount: todos.length };
      sendJson(res, 200, body);
      return true;
    }

    if (pathname === CONSTANTS.TODOS_PATH) {
      if (method === 'GET') {
        const todos = await listTodos(ctx.store);
        const body: TodoListResponse = { todos };
        sendJson(res, 200, body);
        return true;
      }
      if (method === 'POST') {
        const body = await readJsonBody(req, res);
        if (body === undefined) return true;
        const problem = validateCreateBody(body);
        if (problem) return sendError(res, 400, ERROR_CODES.VALIDATION_ERROR, problem);
        const title = (body as { title: string }).title.trim();
        const todo: Todo = await createTodo(ctx.store, { title });
        const response: TodoResponse = { todo };
        sendJson(res, 201, response);
        return true;
      }
      return sendError(res, 405, ERROR_CODES.METHOD_NOT_ALLOWED, '仅支持 GET / POST');
    }

    const todoMatch = /^\/api\/todos\/([^/]+)$/.exec(pathname);
    if (todoMatch) {
      const id = decodeURIComponent(todoMatch[1] ?? '');
      if (method === 'PATCH') {
        const body = await readJsonBody(req, res);
        if (body === undefined) return true;
        const { patch, problem } = validatePatchBody(body);
        if (problem) return sendError(res, 400, ERROR_CODES.VALIDATION_ERROR, problem);
        const updated = await updateTodo(ctx.store, id, patch ?? {});
        if (!updated) return sendError(res, 404, ERROR_CODES.NOT_FOUND, '待办不存在');
        const response: TodoResponse = { todo: updated };
        sendJson(res, 200, response);
        return true;
      }
      if (method === 'DELETE') {
        const removed = await deleteTodo(ctx.store, id);
        if (!removed) return sendError(res, 404, ERROR_CODES.NOT_FOUND, '待办不存在');
        res.writeHead(204);
        res.end();
        return true;
      }
      return sendError(res, 405, ERROR_CODES.METHOD_NOT_ALLOWED, '仅支持 PATCH / DELETE');
    }

    sendError(res, 404, ERROR_CODES.NOT_FOUND, `未知接口：${pathname}`);
    return true;
  } catch {
    sendError(res, 500, ERROR_CODES.INTERNAL_ERROR, '服务内部错误');
    return true;
  }
}
