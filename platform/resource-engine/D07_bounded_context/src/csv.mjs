/** CSV 纯函数：导出/导入只做文本转换，不碰业务。 */
/**
 * 按列声明导出 CSV（表壳与业务共用，保证列顺序、表头与取值口径一致）。
 */
export function toCsvFromColumns(columns, rows) {
    return toCsv(columns.map((column) => column.title), rows.map((row, index) => columns.map((column) => column.value(row, index))));
}
export function toCsv(headers, rows) {
    /**
     * 公式注入防护（OWASP CSV Injection）：以 = + - @ 开头的内容（含前置空白绕过，如 " =1+1"），
     * 或以制表符/回车开头的内容，在 Excel/WPS 打开时可能被当公式执行；前置一个单引号让其按文本显示。
     * 只对字符串生效，number 类型（含负数）保持原样。
     */
    const neutralize = (text) => (/^(?:[\s\u00A0]*[=+\-@]|[\t\r])/.test(text) ? `'${text}` : text);
    const escape = (value) => {
        const raw = value == null ? '' : String(value);
        const text = typeof value === 'string' ? neutralize(raw) : raw;
        return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    return [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n');
}
export function parseCsv(input) {
    const text = input.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const char = text[i];
        if (quoted) {
            if (char === '"' && text[i + 1] === '"') {
                field += '"';
                i += 1;
            }
            else if (char === '"') {
                quoted = false;
            }
            else {
                field += char;
            }
            continue;
        }
        if (char === '"') {
            quoted = true;
        }
        else if (char === ',') {
            row.push(field);
            field = '';
        }
        else if (char === '\n' || char === '\r') {
            if (char === '\r' && text[i + 1] === '\n')
                i += 1;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        }
        else {
            field += char;
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows.filter((item) => item.some((cell) => cell.length > 0));
}
