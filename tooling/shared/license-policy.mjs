/** 许可策略 YAML 子集解析（零依赖；供公共目录工具核对平台许可声明）。 */
export function parseLicensePolicy(text) {
  const out = {};
  let inLicense = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trimEnd();
    if (!line.trim()) continue;
    const top = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (top) { inLicense = top[1] === 'license'; continue; }
    if (!inLicense) continue;
    const sub = /^\s{2}([a-z_]+):\s*(.+?)\s*$/.exec(line);
    if (sub) out[sub[1]] = sub[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}
