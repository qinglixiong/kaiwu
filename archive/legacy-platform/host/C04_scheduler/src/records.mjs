/**
 * C04 调度器 · 运行记录端口与内存默认件。
 *
 * 端口形状（装配侧可换持久化实现）：
 *  - add(entry)：追加一次运行记录；
 *  - list(name?)：按 job 名过滤返回记录清单，不传名返回全部。
 * 记录条目由调度器经端口写入；本层不直接做持久化 IO。
 */

/**
 * 内存运行记录端口（测试与最小默认件）。
 * @returns {{ add: (entry: object) => void, list: (name?: string) => object[] }}
 */
export function createMemoryRecordPort() {
  const runs = [];
  return {
    add(entry) {
      runs.push(Object.freeze({ ...entry }));
    },
    list(name) {
      const all = [...runs];
      return name ? all.filter((r) => r.jobName === name) : all;
    },
  };
}
