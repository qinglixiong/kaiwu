// 表单语义：提交与重置只负责“发意图”，校验与保存归 A04。
// 规则：提交中不重复提交；重置不自动提交。

export function createForm({ id, dispatcher, submitting = false }) {
  const state = { submitting };

  function submit({ source = 'pointer' } = {}) {
    if (state.submitting) return null;
    return dispatcher.dispatch('form.submit', { formId: id, source });
  }

  function reset() {
    return dispatcher.dispatch('form.reset', { formId: id });
  }

  function setSubmitting(next) {
    state.submitting = next === true;
  }

  return { submit, reset, setSubmitting, isSubmitting: () => state.submitting };
}
