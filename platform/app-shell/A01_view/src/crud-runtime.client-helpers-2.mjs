
// 由 crud-runtime.client.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export async function submitMainFormImpl(__ctx, form) {
  const { client, coerceFormValue, createCrudRecord, formActions, omitEmpty, refreshAfterWrite, resource, runAction, showFormErrors, store, updateCrudRecord, validateFormValues, view } = __ctx;

    if (!__ctx.formState) return;
    const values = {};
    for (const field of view.formFields) {
      if (field.readonly) continue;
      const el = form.querySelector(`[name="${field.name}"]`);
      if (!el) continue;
      if (field.type === 'boolean') values[field.name] = el.checked;
      else if (field.type === 'file') values[field.name] = coerceFormValue(field, null, { fileKey: form.querySelector(`[name="${field.name}Key"]`)?.value ?? '' });
      else values[field.name] = coerceFormValue(field, el.value, {});
    }
    __ctx.formState.values = { ...formState.values, ...values };
    const errors = validateFormValues(view, values);
    if (Object.keys(errors).length) { showFormErrors(errors); return; }
    const payloadValues = __ctx.formState.mode === 'add' ? omitEmpty(values) : values;
    store.dispatch(formActions.setValues(payloadValues));
    const res = await runAction(() => {
      if (__ctx.formState.mode === 'add') {
        return store.dispatch(createCrudRecord({ client, values: payloadValues, key: resource }));
      }
      return store.dispatch(updateCrudRecord({
        client,
        id: __ctx.formState.id,
        values: payloadValues,
        version: __ctx.formState.version,
        key: resource,
      }));
    }, __ctx.formState.mode === 'add' ? '已新增' : '已保存');
    if (res.ok) await refreshAfterWrite();

}
export async function uploadFileImpl(__ctx, input) {
  const { XHR, maxUploadBytes, pendingFiles } = __ctx;

    const file = input.files?.[0];
    if (!file) return;
    const fieldWrap = input.closest('.crud-form__field');
    const fieldName = input.name;
    const progress = fieldWrap?.querySelector('[data-role="upload-progress"]');
    const status = fieldWrap?.querySelector('[data-role="upload-status"]');
    const retry = fieldWrap?.querySelector('[data-action="retry-upload"]');
    const setStatus = (text) => { if (status) status.textContent = text; };
    if (file.size > maxUploadBytes) {
      setStatus(`文件超过 ${Math.round(maxUploadBytes / 1024 / 1024)}MB 上限`);
      return;
    }
    pendingFiles.set(fieldName, file);
    if (retry) retry.hidden = true;
    if (progress) { progress.hidden = false; progress.value = 0; }
    setStatus('上传中…');
    const form = new FormData();
    form.append('file', file, file.name);
    try {
      const uploaded = await new Promise((resolve, reject) => {
        if (typeof XHR !== 'function') { reject(new Error('浏览器不支持上传进度')); return; }
        const xhr = new XHR();
        xhr.open('POST', '/files/upload');
        xhr.withCredentials = true;
        xhr.upload.onprogress = (e) => { if (e.lengthComputable && progress) progress.value = Math.round((e.loaded / e.total) * 100); };
        xhr.onload = () => {
          let data = null;
          try { data = JSON.parse(xhr.responseText || '{}'); } catch { data = null; }
          if (xhr.status >= 200 && xhr.status < 300 && data?.key) resolve(data);
          else reject(new Error(data?.error || `上传失败（HTTP ${xhr.status}）`));
        };
        xhr.onerror = () => reject(new Error('网络错误，上传失败'));
        xhr.send(form);
      });
      const hidden = fieldWrap?.querySelector(`input[name="${fieldName}Key"]`);
      if (hidden) hidden.value = uploaded.key;
      if (progress) { progress.value = 100; progress.hidden = true; }
      setStatus(`已上传：${uploaded.name || file.name}`);
      pendingFiles.delete(fieldName);
      const oldLink = fieldWrap?.querySelector('[data-action="download-file"]');
      if (oldLink) oldLink.remove();
    } catch (error) {
      if (progress) progress.hidden = true;
      if (retry) retry.hidden = false;
      setStatus(error?.message || '上传失败，可重试');
    }

}
export async function submitSubFormImpl(__ctx, form) {
  const { coerceFormValue, dialogStack, live, loadRelatedSections, makeClient, omitEmpty, popDialog, subDialogEl, validateFormValues, view } = __ctx;

    if (!__ctx.subFormState) return;
    const targetView = __ctx.subFormState.view;
    const values = {};
    for (const field of targetView.formFields) {
      if (field.readonly) continue;
      const el = form.querySelector(`[name="${field.name}"]`);
      if (!el) continue;
      if (field.type === 'boolean') values[field.name] = el.checked;
      else if (field.type === 'file') values[field.name] = coerceFormValue(field, null, { fileKey: form.querySelector(`[name="${field.name}Key"]`)?.value ?? '' });
      else values[field.name] = coerceFormValue(field, el.value, {});
    }
    for (const [k, v] of Object.entries(__ctx.subFormState.extraValues)) if (values[k] === undefined || values[k] === null) values[k] = v;
    const errors = validateFormValues(targetView, values);
    const summary = subDialogEl.querySelector('[data-role="sub-errors"]');
    if (Object.keys(errors).length) {
      if (summary) { summary.hidden = false; summary.textContent = `请填写：${Object.values(errors).join('；')}`; }
      return;
    }
    try {
      const targetClient = makeClient(__ctx.subFormState.target);
      await targetClient.add(omitEmpty(values));
      const entry = dialogStack.find((d) => d.el === subDialogEl);
      if (entry) popDialog(entry);
      live(`已新增${targetView.title || __ctx.subFormState.target}`);
      await loadRelatedSections();
    } catch (error) {
      if (summary) { summary.hidden = false; summary.textContent = error?.message || '保存失败'; }
    }

}
export async function handleSubEditImpl(__ctx, actionEl) {
  const { askConfirm, hydrateReferenceSelects, live, loadRelatedSections, makeClient, openSimpleDialog, relatedViews, renderCrudForm, subDialogEl, view } = __ctx;

    const action = actionEl.dataset.subAction;
    const target = actionEl.dataset.target;
    const targetView = relatedViews[target];
    if (action === 'add') {
      if (!targetView) { live('缺少子表契约视图'); return; }
      const foreignKey = actionEl.dataset.foreignKey;
      const parentId = actionEl.dataset.parentId;
      __ctx.subFormState = { target, view: targetView, extraValues: { [foreignKey]: parentId }, parentId, relation: actionEl.dataset.relation };
      const formHtml = renderCrudForm(targetView, { mode: 'add', values: { [foreignKey]: parentId } });
      const entry = openSimpleDialog({
        el: subDialogEl,
        html: `<div class="crud-dialog__body"><p role="alert" data-role="sub-errors" hidden></p>${formHtml.replace('<h3 id="crud-dialog-title">', '<h3 id="sub-dialog-title">')}</div>`,
        onClose: () => { __ctx.subFormState = null; },
      });
      hydrateReferenceSelects(entry.el);
    } else if (action === 'delete') {
      const ok = await askConfirm({ title: '移除子项', message: `确认移除该${targetView?.title || '子项'}？`, confirmLabel: '移除', destructive: true });
      if (!ok) return;
      try {
        const targetClient = makeClient(target);
        const version = actionEl.dataset.version ? Number(actionEl.dataset.version) : undefined;
        await targetClient.remove(actionEl.dataset.id, version ? { version } : {});
        live('已移除子项');
        await loadRelatedSections();
      } catch (error) {
        live(error?.message || '移除失败');
      }
    }

}
