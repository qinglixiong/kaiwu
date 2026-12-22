// A03 状态层 · 四个切片（选中 / 表单态 / 会话 / 请求与端缓存）
// 约定：reducer 纯函数、不可变更新；不读时间/随机/网络；业务校验规则不写在这里（由用例层/调用方传入错误）。

export const initialSelection = Object.freeze({ ids: [], primaryId: null });

export function selectionReducer(state = initialSelection, action) {
  switch (action.type) {
    case 'selection/set': {
      const ids = uniqueStrings(action.payload?.ids ?? []);
      const primaryId = action.payload?.primaryId ?? ids[ids.length - 1] ?? null;
      return { ids, primaryId: primaryId && ids.includes(primaryId) ? primaryId : null };
    }
    case 'selection/toggle': {
      const id = String(action.payload?.id ?? '');
      if (!id) return state;
      const additive = action.payload?.additive === true;
      if (!additive) {
        return state.ids.length === 1 && state.ids[0] === id ? { ids: [], primaryId: null } : { ids: [id], primaryId: id };
      }
      const exists = state.ids.includes(id);
      const ids = exists ? state.ids.filter((x) => x !== id) : [...state.ids, id];
      return { ids, primaryId: exists && state.primaryId === id ? (ids[ids.length - 1] ?? null) : id };
    }
    case 'selection/focus': {
      const id = String(action.payload?.id ?? '');
      return id ? { ...state, primaryId: id } : state;
    }
    case 'selection/clear':
      return state.ids.length === 0 && state.primaryId === null ? state : initialSelection;
    default:
      return state;
  }
}

function uniqueStrings(list) {
  const out = [];
  for (const raw of list ?? []) {
    const id = String(raw ?? '');
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function emptyField(value) {
  const text = value == null ? '' : String(value);
  return { value: text, initialValue: text, composing: false, touched: false, error: null };
}

export const initialForm = Object.freeze({ fields: {}, submitting: false, submitError: null, submitCount: 0 });

function patchField(state, field, patch) {
  const name = String(field ?? '');
  if (!name) return state;
  const prev = state.fields[name] ?? emptyField('');
  const next = { ...prev, ...patch };
  if (
    next.value === prev.value &&
    next.initialValue === prev.initialValue &&
    next.composing === prev.composing &&
    next.touched === prev.touched &&
    next.error === prev.error
  ) return state;
  return { ...state, fields: { ...state.fields, [name]: next } };
}

export function formReducer(state = initialForm, action) {
  switch (action.type) {
    case 'form/change':
      return patchField(state, action.payload?.field, {
        value: action.payload?.value == null ? '' : String(action.payload.value),
        composing: action.payload?.composing === true,
        error: null,
      });
    case 'form/commit':
      return patchField(state, action.payload?.field, {
        ...(action.payload?.value != null ? { value: String(action.payload.value) } : {}),
        composing: false,
        touched: true,
      });
    case 'form/clear':
      return patchField(state, action.payload?.field, { value: '', composing: false, touched: true, error: null });
    case 'form/paste':
      return patchField(state, action.payload?.field, {
        value: action.payload?.text == null ? '' : String(action.payload.text),
        composing: false,
        touched: true,
        error: null,
      });
    case 'form/setValues': {
      const values = action.payload?.values ?? {};
      const fields = {};
      for (const [name, value] of Object.entries(values)) fields[name] = emptyField(value);
      return { ...state, fields, submitError: null };
    }
    case 'form/reset': {
      const fields = {};
      for (const [name, f] of Object.entries(state.fields)) fields[name] = emptyField(f.initialValue);
      return { ...state, fields, submitting: false, submitError: null };
    }
    case 'form/setFieldError':
      return patchField(state, action.payload?.field, { error: action.payload?.error ?? null, touched: true });
    case 'form/setErrors': {
      const errors = action.payload?.errors ?? {};
      let next = state;
      for (const [name, error] of Object.entries(errors)) next = patchField(next, name, { error: error ?? null });
      return next;
    }
    case 'form/submitStart':
      return { ...state, submitting: true, submitError: null, submitCount: state.submitCount + 1 };
    case 'form/submitSuccess':
      return { ...state, submitting: false, submitError: null };
    case 'form/submitFailure':
      return { ...state, submitting: false, submitError: action.payload?.error ?? '提交失败' };
    default:
      return state;
  }
}

export const initialSession = Object.freeze({ status: 'anonymous', user: null, error: null });

export function sessionReducer(state = initialSession, action) {
  switch (action.type) {
    case 'session/signIn':
      return { status: 'authenticated', user: action.payload?.user ?? null, error: null };
    case 'session/signOut':
    case 'session/expired':
      return action.type === 'session/expired'
        ? { status: 'anonymous', user: null, error: action.payload?.reason ?? '会话已过期' }
        : initialSession;
    default:
      return state;
  }
}

const IDLE_RESOURCE = Object.freeze({ status: 'idle', rows: [], nextCursor: null, total: null, page: null, pageSize: null, engine: null, error: null, updatedAt: null });

export function resourceEntry(resources, key) {
  return resources[key] ?? IDLE_RESOURCE;
}

export function resourcesReducer(state = {}, action) {
  switch (action.type) {
    case 'resource/request': {
      const key = String(action.payload?.key ?? '');
      if (!key) return state;
      const prev = resourceEntry(state, key);
      return { ...state, [key]: { ...prev, status: 'loading', error: null } };
    }
    case 'resource/success': {
      const key = String(action.payload?.key ?? '');
      if (!key) return state;
      const page = action.payload?.page ?? {};
      return {
        ...state,
        [key]: {
          status: 'success',
          rows: Array.isArray(page.rows) ? page.rows : [],
          nextCursor: page.nextCursor ?? null,
          total: page.total ?? null,
          page: page.page ?? null,
          pageSize: page.pageSize ?? null,
          engine: page.engine ?? null,
          error: null,
          updatedAt: action.payload?.updatedAt ?? null,
        },
      };
    }
    case 'resource/failure': {
      const key = String(action.payload?.key ?? '');
      if (!key) return state;
      const prev = resourceEntry(state, key);
      return { ...state, [key]: { ...prev, status: 'error', error: action.payload?.error ?? '加载失败' } };
    }
    case 'resource/invalidate': {
      const keys = action.payload?.keys ?? (action.payload?.key ? [action.payload.key] : []);
      let changed = false;
      const next = { ...state };
      for (const raw of keys) {
        const key = String(raw ?? '');
        if (!key || !(key in next)) continue;
        next[key] = { ...next[key], status: 'idle', rows: [], nextCursor: null, total: null, page: null, pageSize: null, engine: null, error: null, updatedAt: null };
        changed = true;
      }
      return changed ? next : state;
    }
    default:
      return state;
  }
}
