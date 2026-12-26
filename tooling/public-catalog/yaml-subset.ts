// 严格 YAML 子集解析器（零依赖）：仅支持 asset.yaml 所需的缩进映射与标量列表。
// 不支持锚点、流式集合、多行块标量、复杂引号转义；遇到不支持语法即报错，避免静默误解析。
export type YamlScalar = string | number | boolean | null;
export type YamlValue = YamlScalar | YamlValue[] | YamlObject;
export interface YamlObject { [key: string]: YamlValue }

const scalar = (raw: string): YamlValue => {
  const s = raw.trim();
  if (s === '[]') return [];
  if (s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?[0-9]+$/.test(s)) return Number(s);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const inner = s.slice(1, -1);
    if (/['"\\]/.test(inner)) throw new Error(`不支持含引号或反斜杠的字符串：${s}`);
    return inner;
  }
  if (/^[|>*&!]/.test(s) || /[{}[\]&!]/.test(s)) throw new Error(`不支持的 YAML 标量语法：${s}`);
  return s;
};

export function parseYamlSubset(text: string): YamlObject {
  if (text.includes('\t')) throw new Error('YAML 子集禁止 Tab 缩进');
  const lines = String(text).split('\n');
  const root: YamlObject = {};
  const stack: Array<{ indent: number; container: YamlObject | YamlValue[] }> = [{ indent: -2, container: root }];
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    i += 1;
    if (raw === undefined || !raw.trim() || /^\s*#/.test(raw)) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent % 2 !== 0) throw new Error(`缩进必须为 2 的倍数（第 ${i} 行）`);
    const line = raw.trim();
    while (stack.length > 1) {
      const top = stack[stack.length - 1];
      if (!top || indent > top.indent) break;
      stack.pop();
    }
    const parent = stack[stack.length - 1]?.container;
    if (!parent) throw new Error(`YAML 容器栈为空（第 ${i} 行）`);

    if (line.startsWith('- ')) {
      if (!Array.isArray(parent)) throw new Error(`列表项必须位于数组容器（第 ${i} 行）`);
      parent.push(scalar(line.slice(2)));
      continue;
    }
    const m = /^([A-Za-z][A-Za-z0-9_]*):(?:\s+(.*))?$/.exec(line);
    if (!m) throw new Error(`不支持的 YAML 行（第 ${i} 行）：${line}`);
    const key = m[1];
    const val = m[2];
    if (key === undefined) throw new Error(`不支持的 YAML 行（第 ${i} 行）：${line}`);
    if (Array.isArray(parent)) throw new Error(`数组容器内不允许映射键（第 ${i} 行）`);
    if (Object.prototype.hasOwnProperty.call(parent, key)) throw new Error(`重复键：${key}`);
    if (val === undefined || val === '') {
      const next = lines.slice(i).find((l) => l.trim() && !/^\s*#/.test(l));
      const nextIndent = next ? next.length - next.trimStart().length : -1;
      if (nextIndent > indent) {
        const child: YamlObject | YamlValue[] = next !== undefined && /^\s*-\s/.test(next) ? [] : {};
        parent[key] = child;
        stack.push({ indent, container: child });
      } else {
        parent[key] = null;
      }
    } else {
      parent[key] = scalar(val);
    }
  }
  return root;
}
