// 导航语义：把“跳哪儿”变成意图；有未保存内容时先拦下，等用户确认再放行。
// 本层不管路由怎么实现，也不管守卫弹什么界面。

export function createNavigator({ dispatcher, isDirty = () => false }) {
  const state = { pending: null };

  function request(to, { replace = false, reason = 'link' } = {}) {
    if (reason !== 'program' && isDirty()) {
      state.pending = { to, replace, reason };
      return { blocked: true, pending: { ...state.pending } };
    }
    const record = dispatcher.dispatch('navigation.request', { to, replace, reason });
    return { blocked: false, record };
  }

  // 用户确认离开后放行
  function proceed() {
    if (!state.pending) return null;
    const { to, replace, reason } = state.pending;
    state.pending = null;
    return dispatcher.dispatch('navigation.request', { to, replace, reason });
  }

  function discard() {
    state.pending = null;
  }

  return { request, proceed, discard, pending: () => (state.pending ? { ...state.pending } : null) };
}
