// 输入语义：组合输入、提交、清空、粘贴清洗。
// 关键点：输入法组合中不提交；粘贴进来的是“别人的内容”，先清洗再进系统。

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizePaste(raw, { multiline = false, maxLength = 255 } = {}) {
  let text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    // 控制字符与零宽字符：粘贴里最常见的“看不见的脏东西”
    .replace(CONTROL, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
  text = text.replace(/\n{3,}/g, '\n\n');
  // 单行字段：连续换行并成一个空格，不压缩用户原有的空格
  if (!multiline) text = text.replace(/\n+/g, ' ');
  text = text.trim();
  const truncated = text.length > maxLength;
  if (truncated) text = text.slice(0, maxLength);
  return { text, truncated };
}

export function createInput({ field, value = '', maxLength = 255, multiline = false, dispatcher }) {
  const state = { value: String(value), composing: false };

  function change(next, { composing = state.composing } = {}) {
    state.value = String(next ?? '');
    state.composing = composing === true;
    return dispatcher.dispatch('input.change', {
      field,
      value: state.value,
      composing: state.composing,
    });
  }

  function beginComposition() {
    state.composing = true;
  }

  function endComposition() {
    state.composing = false;
  }

  function commit({ source = 'enter' } = {}) {
    if (state.composing) return null;
    return dispatcher.dispatch('input.commit', { field, value: state.value, source });
  }

  function clear() {
    state.value = '';
    state.composing = false;
    return dispatcher.dispatch('input.clear', { field });
  }

  function paste(raw) {
    const { text, truncated } = sanitizePaste(raw, { multiline, maxLength });
    state.value = text;
    return dispatcher.dispatch('input.paste', { field, text, truncated });
  }

  return { change, commit, clear, paste, beginComposition, endComposition, value: () => state.value, isComposing: () => state.composing };
}
