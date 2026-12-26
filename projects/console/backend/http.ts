/** 后端 HTTP 路由：静态布局项目的轻量只读 API + 本地笔记持久化，零外部依赖。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData, SliceMeta } from '../contracts/types.d.ts';
import { DIRECTORY, DOCUMENTS } from './seed-data.ts';
import { createNotesStore } from './store.ts';

const SLICE_TITLES: Record<string, string> = CONSTANTS.SLICE_TITLES;

function sendJson(res: ServerResponse, status: number, body: ApiOk<unknown> | ApiErrorBody): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: { notesFile: string },
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const route = pathname.slice(CONSTANTS.API_PREFIX.length);
  const store = createNotesStore(ctx.notesFile);
  try {
    if (route === '/health' && method === 'GET') {
      const data: HealthData = {
        status: 'ok', service: CONSTANTS.SERVICE_NAME,
        slices: CONSTANTS.SLICES.length, documents: DOCUMENTS.length,
        directoryMetadataOnly: CONSTANTS.DIRECTORY_METADATA_ONLY,
      };
      sendJson(res, 200, { ok: true, data });
      return true;
    }
    if (route === '/tree' && method === 'GET') {
      const slices: SliceMeta[] = CONSTANTS.SLICES.map((id) => ({
        id: id as SliceMeta['id'], title: SLICE_TITLES[id] ?? id, metadataOnly: id === 'directory',
      }));
      sendJson(res, 200, {
        ok: true,
        data: {
          metadataOnly: CONSTANTS.DIRECTORY_METADATA_ONLY,
          slices,
          directory: DIRECTORY,
        },
      });
      return true;
    }
    if (route === '/docs' && method === 'GET') {
      const docs = DOCUMENTS.map(({ id, label, group, path, body }) => ({ id, label, group, path, length: body.length }));
      sendJson(res, 200, { ok: true, data: { docs } });
      return true;
    }
    if (route.startsWith('/docs/') && method === 'GET') {
      const id = decodeURIComponent(route.slice('/docs/'.length));
      const doc = DOCUMENTS.find((d) => d.id === id);
      if (!doc) {
        sendJson(res, 404, { ok: false, error: { code: ERROR_CODES.NOT_FOUND as ErrorCode, message: '文档不存在' } });
        return true;
      }
      sendJson(res, 200, { ok: true, data: doc });
      return true;
    }
    if (route === '/notes' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { notes: await store.read() } });
      return true;
    }
    if (route === '/notes' && method === 'POST') {
      const body = await readBody(req);
      if (body === null) {
        sendJson(res, 400, { ok: false, error: { code: ERROR_CODES.BAD_JSON as ErrorCode, message: '请求体不是合法 JSON' } });
        return true;
      }
      if (typeof body.id !== 'string' || !body.id) {
        sendJson(res, 422, { ok: false, error: { code: ERROR_CODES.VALIDATION_FAILED as ErrorCode, message: '文档 id 必填' } });
        return true;
      }
      const notes = await store.read();
      notes[body.id] = String(body.text ?? '');
      await store.write(notes);
      sendJson(res, 200, { ok: true, data: { saved: true, notes } });
      return true;
    }
    sendJson(res, 404, { ok: false, error: { code: ERROR_CODES.NOT_FOUND as ErrorCode, message: '未知接口' } });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : '服务内部错误';
    sendJson(res, 500, { ok: false, error: { code: ERROR_CODES.INTERNAL_ERROR as ErrorCode, message } });
    return true;
  }
}
