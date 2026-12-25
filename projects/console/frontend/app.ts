/** 浏览器入口：静态布局交互与文档/笔记网络请求；HTML 由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { DirectoryNode, Notes, SliceMeta } from '../contracts/types.d.ts';
import type { ActiveDoc, DocSummary } from './view-model.ts';
import { createViewModel } from './view-model.ts';
import { renderPage } from './render.ts';

interface AppState {
  slice: string;
  slices: SliceMeta[];
  directory: DirectoryNode[];
  docs: DocSummary[];
  activeDoc: ActiveDoc | null;
  notes: Notes;
  banner: string | null;
  error: string | null;
}

const state: AppState = {
  slice: 'docs',
  slices: [],
  directory: [],
  docs: [],
  activeDoc: null,
  notes: {},
  banner: null,
  error: null,
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface ApiPayload {
  ok?: boolean;
  data?: unknown;
  error?: { code?: string; message?: string };
}

async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(path, init);
  const payload = await res.json() as ApiPayload;
  if (!payload.ok) throw new Error(payload.error?.message ?? '请求失败');
  return payload.data as T;
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    slice: state.slice, slices: state.slices, directory: state.directory,
    docs: state.docs, activeDoc: state.activeDoc, notes: state.notes,
    banner: state.banner, error: state.error,
  }));
  bind();
}

async function openDoc(id: string): Promise<void> {
  state.activeDoc = await api<ActiveDoc>(`${CONSTANTS.DOCS_PATH}/${encodeURIComponent(id)}`);
  paint();
}

function bind(): void {
  document.querySelectorAll<HTMLElement>('[data-slice]').forEach((node) => {
    node.addEventListener('click', () => {
      state.slice = node.dataset.slice ?? '';
      state.banner = null; state.error = null;
      paint();
    });
  });
  document.querySelectorAll<HTMLElement>('[data-doc]').forEach((node) => {
    node.addEventListener('click', () => {
      void openDoc(node.dataset.doc ?? '');
    });
  });
  document.getElementById('note-form')?.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void (async () => {
      const form = event.target as unknown as { elements: Array<{ name: string; value: string }> };
      const input = Object.fromEntries((form.elements ?? []).filter((e) => e.name).map((e) => [e.name, e.value])) as Record<string, string>;
      state.error = null;
      try {
        const result = await api<{ notes: Notes }>(CONSTANTS.NOTES_PATH, 'POST', { id: input.id, text: input.text });
        state.notes = result.notes;
        state.banner = '阅读笔记已保存到本地';
        paint();
      } catch (error) { state.error = errorMessage(error); paint(); }
    })();
  });
}

async function boot(): Promise<void> {
  const [tree, docs, notes] = await Promise.all([
    api<{ slices: SliceMeta[]; directory: DirectoryNode[] }>(CONSTANTS.TREE_PATH),
    api<{ docs: DocSummary[] }>(CONSTANTS.DOCS_PATH),
    api<{ notes: Notes }>(CONSTANTS.NOTES_PATH),
  ]);
  state.slices = tree.slices;
  state.directory = tree.directory;
  state.docs = docs.docs;
  state.notes = notes.notes;
  state.slice = CONSTANTS.SLICES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'docs';
  const first = state.docs[0];
  if (first) await openDoc(first.id);
  else paint();
}

void boot().catch((error) => {
  state.error = errorMessage(error);
  paint();
});
