/** 后端 HTTP 路由：静态布局项目的轻量只读 API + 本地笔记持久化，零外部依赖。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import { DIRECTORY, DOCUMENTS } from './seed-data.ts';
import { createNotesStore } from './store.ts';

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

export async function handleApi(req, res, ctx) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const route = pathname.slice(CONSTANTS.API_PREFIX.length);
  const store = createNotesStore(ctx.notesFile);
  try {
    if (route === '/health' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        data: {
          status: 'ok', service: CONSTANTS.SERVICE_NAME,
          slices: CONSTANTS.SLICES.length, documents: DOCUMENTS.length,
          directoryMetadataOnly: CONSTANTS.DIRECTORY_METADATA_ONLY,
        },
      });
      return true;
    }
    if (route === '/tree' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        data: {
          metadataOnly: CONSTANTS.DIRECTORY_METADATA_ONLY,
          slices: CONSTANTS.SLICES.map((id) => ({ id, title: CONSTANTS.SLICE_TITLES[id], metadataOnly: id === 'directory' })),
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
        sendJson(res, 404, { ok: false, error: { code: ERROR_CODES.NOT_FOUND, message: '文档不存在' } });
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
        sendJson(res, 400, { ok: false, error: { code: ERROR_CODES.BAD_JSON, message: '请求体不是合法 JSON' } });
        return true;
      }
      if (typeof body.id !== 'string' || !body.id) {
        sendJson(res, 422, { ok: false, error: { code: ERROR_CODES.VALIDATION_FAILED, message: '文档 id 必填' } });
        return true;
      }
      const notes = await store.read();
      notes[body.id] = String(body.text ?? '');
      await store.write(notes);
      sendJson(res, 200, { ok: true, data: { saved: true, notes } });
      return true;
    }
    sendJson(res, 404, { ok: false, error: { code: ERROR_CODES.NOT_FOUND, message: '未知接口' } });
    return true;
  } catch (error) {
    sendJson(res, 500, { ok: false, error: { code: ERROR_CODES.INTERNAL_ERROR, message: error?.message ?? '服务内部错误' } });
    return true;
  }
}
