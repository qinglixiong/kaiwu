/**
 * J07 测试夹具 · 内存 KV 平台假库。
 * 满足 E04 KV 适配器要求的热铁盒 Database 形状：get / set / delete / listKeys，
 * 可选 getMany；值按平台约定存字符串（适配器负责 JSON 序列化）。
 * 仅测试使用，不替代生产 KV 实现。
 */
export function createInMemoryKvDb() {
  const map = new Map();

  return {
    /**
     * @param {string} key
     * @returns {Promise<string|null>} 缺失返回 null
     */
    async get(key) {
      return map.has(key) ? map.get(key) : null;
    },

    /**
     * @param {string} key
     * @param {string} value 字符串值
     */
    set(key, value) {
      map.set(key, String(value));
    },

    /** @param {string} key */
    delete(key) {
      map.delete(key);
    },

    /** @returns {Promise<string[]>} 全部键快照 */
    async listKeys() {
      return [...map.keys()];
    },

    /**
     * 批量读取（平台适配器可选优化路径）。
     * @param {string[]} keys
     * @returns {Promise<Map<string, string|null>>}
     */
    async getMany(keys) {
      const out = new Map();
      for (const key of keys) out.set(key, map.has(key) ? map.get(key) : null);
      return out;
    },
  };
}
