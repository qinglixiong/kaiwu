/** 浏览器入口：静态布局交互与文档/笔记网络请求；HTML 由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { createViewModel } from './view-model.ts';
import { renderPage } from './render.ts';
import type { EventLike } from './types.d.ts';

const state = {
  slice: 'docs',
  slices: [],
  directory: [],
  docs: [],
  activeDoc: null,
  notes: {},
  banner: null,
  error: null,
};

async function api(path, method = 'GET', body) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error?.message ?? '请求失败');
  return json.data;
}

function paint() {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    slice: state.slice, slices: state.slices, directory: state.directory,
    docs: state.docs, activeDoc: state.activeDoc, notes: state.notes,
    banner: state.banner, error: state.error,
  }));
  bind();
}

async function openDoc(id) {
  state.activeDoc = await api(`${CONSTANTS.DOCS_PATH}/${encodeURIComponent(id)}`);
  paint();
}

function bind() {
  document.querySelectorAll('[data-slice]').forEach((node) => {
    (node as any).addEventListener('click', () => {
      state.slice = node.dataset.slice;
      state.banner = null; state.error = null;
      paint();
    });
  });
  document.querySelectorAll('[data-doc]').forEach((node) => {
    (node as any).addEventListener('click', () => {
      void openDoc(node.dataset.doc);
    });
  });
  document.getElementById('note-form')?.addEventListener('submit', ((event: EventLike) => {
    event.preventDefault();
    void (async () => {
      const form = event.target as unknown as { elements: Array<{ name: string; value: string }> };
      const input = Object.fromEntries((form.elements ?? []).filter((e) => e.name).map((e) => [e.name, e.value]));
      state.error = null;
      try {
        const result = await api(CONSTANTS.NOTES_PATH, 'POST', { id: input.id, text: input.text });
        state.notes = result.notes;
        state.banner = '阅读笔记已保存到本地';
        paint();
      } catch (error) { state.error = error.message; paint(); }
    })();
  }) as unknown as EventListener);
}

async function boot() {
  const [tree, docs, notes] = await Promise.all([
    api(CONSTANTS.TREE_PATH),
    api(CONSTANTS.DOCS_PATH),
    api(CONSTANTS.NOTES_PATH),
  ]);
  state.slices = tree.slices;
  state.directory = tree.directory;
  state.docs = docs.docs;
  state.notes = notes.notes;
  state.slice = CONSTANTS.SLICES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'docs';
  if (state.docs.length) await openDoc(state.docs[0].id);
  else paint();
}

void boot().catch((error) => {
  state.error = error.message;
  paint();
});
