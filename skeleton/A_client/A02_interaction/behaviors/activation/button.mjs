// 触发语义：按钮、链接、单元格的“按下”都走这里。
// 规则：禁用不触发；等待中默认不重复触发；空格键必须阻止页面滚动。

export function createActivation({ id, dispatcher, disabled = false, loading = false, lockWhilePending = true }) {
  const state = { disabled, loading };

  function canActivate() {
    if (state.disabled) return false;
    if (state.loading && lockWhilePending) return false;
    return true;
  }

  function activate({ source = 'pointer' } = {}) {
    if (!canActivate()) return null;
    return dispatcher.dispatch('button.activate', { id, source });
  }

  // 键盘语义：Enter/Space 等同按下；空格要 preventDefault 防滚动
  function keyDown(key) {
    const k = key.toLowerCase();
    if (k !== 'enter' && k !== 'space') return null;
    const result = activate({ source: 'keyboard' });
    return { result, preventDefault: k === 'space' && canActivate() };
  }

  function setDisabled(next) {
    state.disabled = next === true;
  }

  function setLoading(next) {
    state.loading = next === true;
  }

  function isBusy() {
    return state.disabled || state.loading;
  }

  return { activate, keyDown, setDisabled, setLoading, isBusy, canActivate };
}
