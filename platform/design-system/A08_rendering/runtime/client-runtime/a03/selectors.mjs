// A03 状态层 · 选择器（派生状态只在这里算，reducer 不存可推导值）
// 用 createSelector 记忆化，避免每次返回新数组/新对象导致订阅误触发。
import { createSelector } from './store.mjs';
import { initialSelection, initialForm, initialSession } from './slices.mjs';
import { resourceEntry } from './slices.mjs';

export const selectSelection = (state) => state.selection ?? initialSelection;
export const selectSelectedIds = createSelector(selectSelection, (s) => s.ids);
export const selectPrimaryId = createSelector(selectSelection, (s) => s.primaryId);

export const selectForm = (state) => state.form ?? initialForm;
export const selectFormFields = createSelector(selectForm, (f) => f.fields);
export const selectFormField = (field) => (state) => selectFormFields(state)[field] ?? null;
export const selectFormValues = createSelector(selectFormFields, (fields) => {
  const values = {};
  for (const [name, f] of Object.entries(fields)) values[name] = f.value;
  return values;
});
export const selectFormErrors = createSelector(selectFormFields, (fields) => {
  const errors = {};
  for (const [name, f] of Object.entries(fields)) if (f.error) errors[name] = f.error;
  return errors;
});
export const selectFormDirty = createSelector(selectFormFields, (fields) =>
  Object.values(fields).some((f) => f.value !== f.initialValue),
);
export const selectIsSubmitting = createSelector(selectForm, (f) => f.submitting === true);
export const selectSubmitError = createSelector(selectForm, (f) => f.submitError ?? null);
export const selectCanSubmit = createSelector(
  [selectFormFields, selectIsSubmitting],
  (fields, submitting) => !submitting && Object.values(fields).every((f) => !f.error),
);

export const selectSession = (state) => state.session ?? initialSession;
export const selectIsAuthenticated = createSelector(selectSession, (s) => s.status === 'authenticated');
export const selectUser = createSelector(selectSession, (s) => s.user);

export const selectResources = (state) => state.resources ?? {};
export const selectResource = (key) => createSelector(selectResources, (r) => resourceEntry(r, key));
export const selectResourceRows = (key) => createSelector(selectResource(key), (entry) => entry.rows);
export const selectResourceStatus = (key) => createSelector(selectResource(key), (entry) => entry.status);
export const selectResourceError = (key) => createSelector(selectResource(key), (entry) => entry.error);

export const selectSelectedEntities = (resourceKey) =>
  createSelector([selectResourceRows(resourceKey), selectSelectedIds], (rows, ids) =>
    rows.filter((row) => ids.includes(row.id)),
  );
