/** 许可策略 YAML 子集解析（零依赖；供公共目录工具核对平台许可声明）。 */
export function parseLicensePolicy(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let inLicense = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trimEnd();
    if (!line.trim()) continue;
    const top = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (top) { inLicense = top[1] === 'license'; continue; }
    if (!inLicense) continue;
    const sub = /^\s{2}([a-z_]+):\s*(.+?)\s*$/.exec(line);
    if (sub) {
      const key = sub[1];
      const value = sub[2];
      if (key !== undefined && value !== undefined) out[key] = value.replace(/^['"]|['"]$/g, '');
    }
  }
  return out;
}
