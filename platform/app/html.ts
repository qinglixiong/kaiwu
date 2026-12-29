/**
 * HTML 文本转义。字符串片段只保留这一处用途：布局与页面都已由 React 绑定输出，
 * 只有 `shellDocumentHtml` 拼接文档外壳仍需转义属性与标题。
 */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}
