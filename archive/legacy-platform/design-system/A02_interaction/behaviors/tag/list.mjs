// 标签语义：激活与移除；移除后把焦点交给邻居，不能让焦点掉到 body。

export function createTagList({ tags = [], dispatcher }) {
  const state = { tags: tags.map((t) => ({ ...t })) };

  function find(id) {
    return state.tags.findIndex((t) => t.id === id);
  }

  function activate(id) {
    if (find(id) < 0) return null;
    return dispatcher.dispatch('tag.activate', { tagId: id });
  }

  function remove(id, { source = 'keyboard' } = {}) {
    const index = find(id);
    if (index < 0) return null;
    const record = dispatcher.dispatch('tag.remove', { tagId: id, source });
    state.tags.splice(index, 1);
    const nextFocus = state.tags[index]?.id ?? state.tags[index - 1]?.id ?? null;
    return { record, nextFocus };
  }

  return { activate, remove, ids: () => state.tags.map((t) => t.id) };
}
