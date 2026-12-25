// A07 测试替身：浏览器 IndexedDB 最小内存子集（open / objectStore / transaction / get·getAll·put·delete）
// 只供本层单测注入；不参与生产运行时。
function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createFakeIndexedDB() {
  const databases = new Map();

  function makeRequest(result) {
    const request = { result, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => request.onsuccess?.(request.result));
    return request;
  }

  return {
    open(name) {
      const request = {};
      queueMicrotask(() => {
        let state = databases.get(name);
        if (!state) {
          state = { stores: new Map() };
          databases.set(name, state);
        }
        const db = {
          objectStoreNames: { contains: (storeName) => state.stores.has(storeName) },
          createObjectStore(storeName) {
            if (!state.stores.has(storeName)) state.stores.set(storeName, new Map());
            return {};
          },
          close() {},
          transaction(storeName, mode = 'readonly') {
            const map = state.stores.get(storeName);
            if (!map) throw new Error(`IndexedDB 对象仓库不存在：${storeName}`);
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            tx.objectStore = () => ({
              getAll: () => makeRequest([...map.values()].map(clone)),
              get: (id) => makeRequest(map.has(id) ? clone(map.get(id)) : undefined),
              put: (value) => {
                if (mode !== 'readwrite') throw new Error('只读事务不能写入');
                map.set(value.id, clone(value));
                return makeRequest(value.id);
              },
              delete: (id) => {
                if (mode !== 'readwrite') throw new Error('只读事务不能删除');
                map.delete(id);
                return makeRequest(undefined);
              },
            });
            queueMicrotask(() => tx.oncomplete?.());
            return tx;
          },
        };
        request.result = db;
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}
