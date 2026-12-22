// A03 状态层 · 动作构造器（动作名受控，切片 reducer 只认这些 type）

export const selectionActions = {
  set: (ids, primaryId) => ({ type: 'selection/set', payload: { ids, primaryId } }),
  toggle: (id, additive = false) => ({ type: 'selection/toggle', payload: { id, additive } }),
  focus: (id) => ({ type: 'selection/focus', payload: { id } }),
  clear: () => ({ type: 'selection/clear' }),
};

export const formActions = {
  change: (field, value, composing = false) => ({ type: 'form/change', payload: { field, value, composing } }),
  commit: (field, value) => ({ type: 'form/commit', payload: { field, value } }),
  clear: (field) => ({ type: 'form/clear', payload: { field } }),
  paste: (field, text, truncated = false) => ({ type: 'form/paste', payload: { field, text, truncated } }),
  setValues: (values) => ({ type: 'form/setValues', payload: { values } }),
  reset: () => ({ type: 'form/reset' }),
  setFieldError: (field, error) => ({ type: 'form/setFieldError', payload: { field, error } }),
  setErrors: (errors) => ({ type: 'form/setErrors', payload: { errors } }),
  submitStart: () => ({ type: 'form/submitStart' }),
  submitSuccess: () => ({ type: 'form/submitSuccess' }),
  submitFailure: (error) => ({ type: 'form/submitFailure', payload: { error } }),
};

export const sessionActions = {
  signIn: (user) => ({ type: 'session/signIn', payload: { user } }),
  signOut: () => ({ type: 'session/signOut' }),
  expired: (reason) => ({ type: 'session/expired', payload: { reason } }),
};

export const resourceActions = {
  request: (key) => ({ type: 'resource/request', payload: { key } }),
  success: (key, page, updatedAt = null) => ({ type: 'resource/success', payload: { key, page, updatedAt } }),
  failure: (key, error) => ({ type: 'resource/failure', payload: { key, error } }),
  invalidate: (...keys) => ({ type: 'resource/invalidate', payload: { keys } }),
};
