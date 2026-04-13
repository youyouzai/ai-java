import { api } from './api-client.js';
import {
  mountOrchestrationList,
  setOrchestrationListToast,
  loadOrchestrationList
} from './orch-list-core.js';

let modelsCache = [];
let apisCache = [];
let apiDetailContextId = null;

const apisPagerState = {
  page: 1,
  pageSize: 20
};

function showModal(elId) {
  bootstrap.Modal.getOrCreateInstance(document.getElementById(elId)).show();
}

function hideModal(elId) {
  const el = document.getElementById(elId);
  const m = bootstrap.Modal.getInstance(el);
  if (m) m.hide();
}

function toast(message, variant = 'success') {
  const root = document.getElementById('toast-root');
  const id = `toast-${Date.now()}`;
  const bg =
    variant === 'danger'
      ? 'danger'
      : variant === 'warning'
        ? 'warning'
        : variant === 'info'
          ? 'info'
          : 'success';
  const closeWhite = variant === 'warning' ? '' : ' btn-close-white';
  root.insertAdjacentHTML(
    'beforeend',
    `<div id="${id}" class="toast align-items-center text-bg-${bg} border-0" role="alert">
      <div class="d-flex"><div class="toast-body">${escapeHtml(message)}</div>
      <button type="button" class="btn-close${closeWhite} me-2 m-auto" data-bs-dismiss="toast"></button></div></div>`
  );
  const t = new bootstrap.Toast(document.getElementById(id), { delay: 3200 });
  t.show();
}

async function refreshWorkspace() {
  const [m, a] = await Promise.all([api('/api/models'), api('/api/apis')]);
  modelsCache = m;
  apisCache = a;
  renderModelsTable();
  renderApisTable();
  fillSyncModelSelect();
  fillApiModelSelect();
}

function renderModelsTable() {
  const tb = document.querySelector('#models-table tbody');
  tb.innerHTML = '';
  if (!modelsCache.length) {
    tb.innerHTML =
      '<tr><td colspan="5" class="text-muted text-center py-4">暂无模型</td></tr>';
    return;
  }
  for (const m of modelsCache) {
    const apiCount = apisCache.filter((a) => a.modelId === m.id).length;
    const tr = document.createElement('tr');
    const statusBadge = m.published
      ? '<span class="badge bg-success">已发布</span>'
      : '<span class="badge bg-secondary">草稿</span>';
    tr.innerHTML = `
      <td><strong>${escapeHtml(m.displayName || m.name)}</strong><br/><code class="small">${escapeHtml(m.name)}</code></td>
      <td><code>${escapeHtml(m.tableName)}</code></td>
      <td>${statusBadge}</td>
      <td><span class="badge rounded-pill bg-primary-subtle text-primary-emphasis">${apiCount}</span></td>
      <td class="text-nowrap"></td>`;
    const td = tr.querySelector('td:last-child');
    const addBtn = (cls, icon, label, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-sm ${cls} me-1 mb-1`;
      b.innerHTML = `<i class="bi ${icon}"></i> ${label}`;
      b.addEventListener('click', onClick);
      td.appendChild(b);
    };
    addBtn('btn-outline-secondary', 'bi-eye', '查看', () => openModelDetail(m.id));
    addBtn('btn-outline-primary', 'bi-pencil', '编辑', () => openModelForm(m));
    if (!m.published) {
      addBtn('btn-outline-success', 'bi-cloud-upload', '发布', () => publishModel(m.id));
    }
    if (m.published) {
      addBtn('btn-outline-success', 'bi-lightning-charge', '生成 API', () => syncModelApis(m.id));
      addBtn('btn-outline-primary', 'bi-table', '表数据', () => openTableDataDialog(m));
    }
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-outline-danger me-1 mb-1';
    delBtn.innerHTML = '<i class="bi bi-trash"></i> 删除';
    if (m.published) {
      delBtn.disabled = true;
      delBtn.title = '已发布模型暂不可删除';
    } else {
      delBtn.addEventListener('click', () => deleteModel(m.id));
    }
    td.appendChild(delBtn);
    const exportGroup = document.createElement('div');
    exportGroup.className = 'btn-group me-1 mb-1';
    exportGroup.innerHTML = `
      <button type="button" class="btn btn-sm btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false">
        <i class="bi bi-download"></i> 导出
      </button>
      <ul class="dropdown-menu dropdown-menu-end">
        <li><a class="dropdown-item" href="/api/export/models/${encodeURIComponent(m.id)}/model.json" download>模型 JSON</a></li>
        <li><hr class="dropdown-divider" /></li>
        ${
          m.published
            ? `<li><a class="dropdown-item" href="/api/export/models/${encodeURIComponent(m.id)}/schema.sql" download>建表 SQL</a></li>
               <li><a class="dropdown-item" href="/api/export/models/${encodeURIComponent(m.id)}/openapi.json" download>OpenAPI（本模型）</a></li>`
            : `<li><span class="dropdown-item disabled small text-muted">建表 SQL（需已发布）</span></li>
               <li><span class="dropdown-item disabled small text-muted">OpenAPI（需已发布）</span></li>`
        }
      </ul>`;
    td.appendChild(exportGroup);
    tb.appendChild(tr);
  }
  /** 表格区域有 overflow:auto，默认 absolute 下拉会撑出滚动条；改用 fixed 策略贴视口定位 */
  document.querySelectorAll('#models-table [data-bs-toggle="dropdown"]').forEach((toggle) => {
    bootstrap.Dropdown.getOrCreateInstance(toggle, {
      popperConfig: { strategy: 'fixed' }
    });
  });
}

function kindBadgeClass(kind) {
  if (kind === 'generated') return 'kind-gen';
  if (kind === 'orchestration') return 'kind-orch';
  return 'kind-custom';
}

/** 编排类 API 与 orchestrations 表同 id，直接进入编排画布编辑 */
function openOrchestrationInCanvas(orchId) {
  if (!orchId) return;
  window.location.href = `/orchestrator-canvas.html?canvas=${encodeURIComponent(orchId)}`;
}

function maxApisPage() {
  const total = apisCache.length;
  const { pageSize } = apisPagerState;
  if (total === 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

function updateApisPagerUI() {
  const info = document.getElementById('apis-pager-info');
  const prev = document.getElementById('apis-prev');
  const next = document.getElementById('apis-next');
  const sizeSel = document.getElementById('apis-page-size');
  if (!info || !prev || !next) return;

  const total = apisCache.length;
  const { page, pageSize } = apisPagerState;
  const max = maxApisPage();
  if (page > max) apisPagerState.page = max;

  const p = apisPagerState.page;
  const from = total === 0 ? 0 : (p - 1) * pageSize + 1;
  const to = Math.min(p * pageSize, total);
  info.textContent = `共 ${total} 条 · 第 ${p} / ${max} 页 · 本页 ${from}–${to}`;
  prev.disabled = p <= 1 || total === 0;
  next.disabled = p >= max || total === 0;

  if (sizeSel && String(pageSize) !== sizeSel.value) {
    sizeSel.value = String([10, 20, 50, 100].includes(pageSize) ? pageSize : 20);
  }
}

function renderApisTable() {
  const tb = document.querySelector('#apis-table tbody');
  tb.innerHTML = '';
  if (!apisCache.length) {
    tb.innerHTML =
      '<tr><td colspan="7" class="text-muted text-center py-4">暂无 API</td></tr>';
    updateApisPagerUI();
    return;
  }

  const max = maxApisPage();
  if (apisPagerState.page > max) apisPagerState.page = max;
  const { page, pageSize } = apisPagerState;
  const start = (page - 1) * pageSize;
  const pageRows = apisCache.slice(start, start + pageSize);

  for (const a of pageRows) {
    const tr = document.createElement('tr');
    const en = a.enabled
      ? '<span class="badge bg-success">是</span>'
      : '<span class="badge bg-secondary">否</span>';
    const modelCell = a.modelName ? `<code>${escapeHtml(a.modelName)}</code>` : '—';
    tr.innerHTML = `
      <td>${escapeHtml(a.name)}</td>
      <td><span class="badge ${kindBadgeClass(a.kind)}">${escapeHtml(a.kind)}</span></td>
      <td><code>${escapeHtml(a.method)}</code></td>
      <td class="cell-truncate"><code title="${escapeAttr(a.path)}">${escapeHtml(a.path)}</code></td>
      <td>${en}</td>
      <td>${modelCell}</td>
      <td class="text-nowrap"></td>`;
    const td = tr.querySelector('td:last-child');
    const addBtn = (cls, icon, label, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-sm ${cls} me-1 mb-1`;
      b.innerHTML = `<i class="bi ${icon}"></i> ${label}`;
      b.addEventListener('click', onClick);
      td.appendChild(b);
    };
    addBtn('btn-outline-secondary', 'bi-eye', '查看', () => openApiDetail(a.id));
    addBtn('btn-outline-primary', 'bi-pencil', '编辑', () =>
      a.kind === 'orchestration' ? openOrchestrationInCanvas(a.id) : openApiEditor(a)
    );
    addBtn('btn-outline-danger', 'bi-trash', '删除', () => deleteApiRow(a));
    tb.appendChild(tr);
  }
  updateApisPagerUI();
}

function fillSyncModelSelect() {
  const sel = document.getElementById('sync-model-select');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">— 选择模型 —</option>';
  for (const m of modelsCache.filter((x) => x.published)) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = `${m.displayName || m.name} (${m.name})`;
    sel.appendChild(o);
  }
  if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

function fillApiModelSelect() {
  const sel = document.getElementById('api-custom-model');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">— 无 —</option>';
  for (const m of modelsCache) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = `${m.displayName || m.name} (${m.name})`;
    sel.appendChild(o);
  }
  if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

async function openModelDetail(id) {
  try {
    const m = await api(`/api/models/${id}`);
    const fields = (m.fields || [])
      .map(
        (f) =>
          `<tr><td><code>${escapeHtml(f.name)}</code></td><td>${escapeHtml(f.type)}</td><td>${f.required ? '是' : '否'}</td></tr>`
      )
      .join('');
    document.getElementById('model-detail-body').innerHTML = `
      <dl class="row small mb-0">
        <dt class="col-sm-3">名称</dt><dd class="col-sm-9"><code>${escapeHtml(m.name)}</code></dd>
        <dt class="col-sm-3">显示名</dt><dd class="col-sm-9">${escapeHtml(m.displayName || '—')}</dd>
        <dt class="col-sm-3">表名</dt><dd class="col-sm-9"><code>${escapeHtml(m.tableName)}</code></dd>
        <dt class="col-sm-3">状态</dt><dd class="col-sm-9">${m.published ? '已发布' : '草稿'}</dd>
        <dt class="col-sm-3">说明</dt><dd class="col-sm-9">${escapeHtml(m.description || '—')}</dd>
      </dl>
      <h6 class="mt-3">字段</h6>
      <div class="table-responsive"><table class="table table-sm table-bordered mb-0">
        <thead><tr><th>字段名</th><th>类型</th><th>必填</th></tr></thead>
        <tbody>${fields || '<tr><td colspan="3" class="text-muted">无</td></tr>'}</tbody>
      </table></div>`;
    showModal('modalModelDetail');
  } catch (e) {
    toast(e.message, 'danger');
  }
}

async function publishModel(id) {
  try {
    await api(`/api/models/${id}/publish`, { method: 'POST', body: {} });
    toast('发布成功');
    await refreshWorkspace();
  } catch (e) {
    toast(e.message, 'danger');
  }
}

async function syncModelApis(id) {
  const m = modelsCache.find((x) => x.id === id);
  if (!m?.published) {
    toast('请先发布模型后再生成 API', 'warning');
    return;
  }
  try {
    await api(`/api/models/${id}/sync-generated-apis`, { method: 'POST', body: {} });
    toast('已同步该模型的 5 条 CRUD API');
    await refreshWorkspace();
  } catch (e) {
    toast(e.message, 'danger');
  }
}

async function deleteModel(id) {
  if (!confirm('确定删除该草稿模型？')) return;
  try {
    await api(`/api/models/${id}`, { method: 'DELETE' });
    toast('已删除');
    await refreshWorkspace();
  } catch (e) {
    toast(e.message, 'danger');
  }
}

const FIELD_TYPES = ['string', 'text', 'integer', 'number', 'boolean', 'datetime', 'json'];

function addFieldRow(tbody, field = {}) {
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><input type="text" class="form-control form-control-sm f-name" value="${escapeAttr(field.name || '')}" placeholder="name" /></td>
    <td><select class="form-select form-select-sm f-type">${FIELD_TYPES.map(
      (t) => `<option value="${t}" ${field.type === t ? 'selected' : ''}>${t}</option>`
    ).join('')}</select></td>
    <td><input type="checkbox" class="form-check-input f-req" ${field.required ? 'checked' : ''} /></td>
    <td><button type="button" class="btn btn-sm btn-outline-danger btn-rm-field">删</button></td>`;
  tr.querySelector('.btn-rm-field').addEventListener('click', () => tr.remove());
  tbody.appendChild(tr);
}

function openModelForm(model = null) {
  const pub = Boolean(model?.published);
  document.getElementById('model-edit-published').value = pub ? '1' : '';
  document.getElementById('model-published-hint').classList.toggle('d-none', !pub);
  document.getElementById('fieldset-model-fields').classList.toggle('d-none', pub);
  document.getElementById('modal-model-title').textContent = pub
    ? '编辑模型（显示名与说明）'
    : model
      ? '编辑模型'
      : '新建模型';
  document.getElementById('model-edit-id').value = model?.id || '';
  document.getElementById('model-name').value = model?.name || '';
  document.getElementById('model-name').disabled = !!model;
  document.getElementById('model-name').required = !pub;
  document.getElementById('model-display').value = model?.displayName || '';
  document.getElementById('model-table').value = model?.tableName || '';
  document.getElementById('model-table').disabled = pub;
  document.getElementById('model-desc').value = model?.description || '';
  document.getElementById('model-error').textContent = '';
  const tbody = document.querySelector('#fields-table tbody');
  tbody.innerHTML = '';
  if (!pub) {
    const fields = model?.fields?.length ? model.fields : [{ name: 'title', type: 'string', required: true }];
    fields.forEach((f) => addFieldRow(tbody, f));
  }
  showModal('modalModelForm');
}

document.getElementById('btn-new-model').addEventListener('click', () => openModelForm(null));
document.getElementById('btn-refresh-models').addEventListener('click', () =>
  refreshWorkspace().catch((e) => toast(e.message, 'danger'))
);

document.getElementById('btn-add-field').addEventListener('click', () => {
  addFieldRow(document.querySelector('#fields-table tbody'), { name: '', type: 'string', required: false });
});

document.getElementById('form-model').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('model-error');
  err.textContent = '';
  const id = document.getElementById('model-edit-id').value;
  const pub = document.getElementById('model-edit-published').value === '1';

  if (pub && id) {
    try {
      await api(`/api/models/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          displayName: document.getElementById('model-display').value.trim() || undefined,
          description: document.getElementById('model-desc').value.trim() || undefined
        })
      });
      hideModal('modalModelForm');
      toast('已更新显示名与说明');
      await refreshWorkspace();
    } catch (e) {
      err.textContent = e.message;
    }
    return;
  }

  const tbody = document.querySelector('#fields-table tbody');
  const fields = [];
  tbody.querySelectorAll('tr').forEach((tr) => {
    const name = tr.querySelector('.f-name').value.trim();
    if (!name) return;
    fields.push({
      name,
      type: tr.querySelector('.f-type').value,
      required: tr.querySelector('.f-req').checked
    });
  });
  if (!fields.length) {
    err.textContent = '至少需要一个字段';
    return;
  }
  const payload = {
    name: document.getElementById('model-name').value.trim(),
    displayName: document.getElementById('model-display').value.trim() || undefined,
    tableName: document.getElementById('model-table').value.trim() || undefined,
    description: document.getElementById('model-desc').value.trim() || undefined,
    fields
  };
  try {
    if (id) {
      await api(`/api/models/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await api('/api/models', { method: 'POST', body: JSON.stringify(payload) });
    }
    hideModal('modalModelForm');
    toast('模型已保存');
    await refreshWorkspace();
  } catch (e) {
    err.textContent = e.message;
  }
});

async function openApiDetail(id) {
  try {
    apiDetailContextId = id;
    const a = await api(`/api/apis/${id}`);
    const metaStr = a.meta != null ? JSON.stringify(a.meta, null, 2) : '—';
    document.getElementById('api-detail-body').innerHTML = `
      <dl class="row small mb-0">
        <dt class="col-sm-3">ID</dt><dd class="col-sm-9"><code>${escapeHtml(a.id)}</code></dd>
        <dt class="col-sm-3">类型</dt><dd class="col-sm-9"><span class="badge ${kindBadgeClass(a.kind)}">${escapeHtml(a.kind)}</span></dd>
        <dt class="col-sm-3">名称</dt><dd class="col-sm-9">${escapeHtml(a.name)}</dd>
        <dt class="col-sm-3">说明</dt><dd class="col-sm-9">${escapeHtml(a.description || '—')}</dd>
        <dt class="col-sm-3">方法</dt><dd class="col-sm-9"><code>${escapeHtml(a.method)}</code></dd>
        <dt class="col-sm-3">路径</dt><dd class="col-sm-9"><code>${escapeHtml(a.path)}</code></dd>
        <dt class="col-sm-3">启用</dt><dd class="col-sm-9">${a.enabled ? '是' : '否'}</dd>
        <dt class="col-sm-3">关联模型</dt><dd class="col-sm-9">${a.modelName ? escapeHtml(a.modelName) : '—'}</dd>
        <dt class="col-sm-3">创建 / 更新</dt><dd class="col-sm-9">${escapeHtml(a.createdAt || '—')} · ${escapeHtml(a.updatedAt || '—')}</dd>
      </dl>
      <h6 class="mt-3">meta</h6>
      <pre class="bg-light border rounded p-2 small mb-0" style="max-height: 240px; overflow: auto">${escapeHtml(metaStr)}</pre>`;
    showModal('modalApiDetail');
  } catch (e) {
    toast(e.message, 'danger');
  }
}

document.getElementById('btn-api-detail-edit').addEventListener('click', () => {
  if (!apiDetailContextId) return;
  hideModal('modalApiDetail');
  const a = apisCache.find((x) => x.id === apiDetailContextId);
  if (!a) return;
  if (a.kind === 'orchestration') openOrchestrationInCanvas(a.id);
  else openApiEditor(a);
});

function setApiEditorSections(kind) {
  document.getElementById('section-api-generated').classList.toggle('d-none', kind !== 'generated');
  document.getElementById('section-api-custom').classList.toggle('d-none', kind !== 'custom');
  document.getElementById('section-api-orch').classList.toggle('d-none', kind !== 'orchestration');
  document.getElementById('wrap-api-enabled').classList.toggle('d-none', kind === 'orchestration');
}

function openApiEditor(a) {
  document.getElementById('api-error').textContent = '';
  document.getElementById('api-edit-id').value = a.id;
  document.getElementById('api-edit-kind').value = a.kind;
  document.getElementById('api-name').value = a.name || '';
  document.getElementById('api-description').value = a.description || '';
  document.getElementById('api-enabled').checked = !!a.enabled;

  if (a.kind === 'custom') {
    document.getElementById('modal-api-editor-title').textContent = '编辑自定义 API';
    document.getElementById('api-custom-path').value = a.path || '';
    document.getElementById('api-custom-method').value = (a.method || 'GET').toUpperCase();
    document.getElementById('api-custom-model').value = a.modelId || '';
    document.getElementById('api-custom-meta').value = JSON.stringify(a.meta ?? {}, null, 2);
  } else if (a.kind === 'generated') {
    document.getElementById('modal-api-editor-title').textContent = '编辑模型生成 API';
    document.getElementById('api-gen-path').value = a.path || '';
    document.getElementById('api-gen-method').value = a.method || '';
  } else if (a.kind === 'orchestration') {
    document.getElementById('modal-api-editor-title').textContent = '编辑编排 API';
    document.getElementById('api-orch-path').value = a.path || '';
    document.getElementById('api-orch-method').value = (a.method || 'POST').toUpperCase();
  }

  setApiEditorSections(a.kind);
  showModal('modalApiEditor');
}

async function deleteApiRow(a) {
  const label = `${a.name} (${a.kind})`;
  if (!confirm(`确定删除 API？\n${label}`)) return;
  try {
    await api(`/api/apis/${a.id}`, { method: 'DELETE' });
    toast('已删除');
    await refreshWorkspace();
  } catch (e) {
    toast(e.message, 'danger');
  }
}

document.getElementById('form-api').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('api-error');
  err.textContent = '';
  const id = document.getElementById('api-edit-id').value;
  const kind = document.getElementById('api-edit-kind').value;
  const name = document.getElementById('api-name').value.trim();
  const description = document.getElementById('api-description').value.trim();
  const enabled = document.getElementById('api-enabled').checked;

  try {
    if (!id) {
      err.textContent = '请通过「画布编排」或「从模型生成」新增 API，本表单仅用于编辑已有条目。';
      return;
    }
    if (kind === 'custom') {
      const path = document.getElementById('api-custom-path').value.trim();
      const method = document.getElementById('api-custom-method').value;
      const modelId = document.getElementById('api-custom-model').value || undefined;
      let meta = {};
      const metaRaw = document.getElementById('api-custom-meta').value.trim();
      if (metaRaw) meta = JSON.parse(metaRaw);
      await api(`/api/apis/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, description, path, method, modelId, enabled, meta })
      });
      toast('已保存');
    } else if (kind === 'generated') {
      await api(`/api/apis/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, description, enabled })
      });
      toast('已保存');
    } else if (kind === 'orchestration') {
      const outputPath = document.getElementById('api-orch-path').value.trim();
      const method = document.getElementById('api-orch-method').value;
      await api(`/api/apis/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, description, outputPath, method })
      });
      toast('已保存');
    }
    hideModal('modalApiEditor');
    await refreshWorkspace();
  } catch (ex) {
    err.textContent = ex.message || String(ex);
  }
});

document.getElementById('btn-api-orch-open-canvas')?.addEventListener('click', () => {
  const id = document.getElementById('api-edit-id')?.value?.trim();
  const u = new URL('orchestrator-canvas.html', window.location.href);
  if (id) u.searchParams.set('canvas', id);
  window.open(u.toString(), '_blank', 'noopener,noreferrer');
});

document.getElementById('btn-api-orch-goto-orch-tab')?.addEventListener('click', () => {
  bootstrap.Modal.getInstance(document.getElementById('modalApiEditor'))?.hide();
  const tabBtn = document.getElementById('tab-orch-btn');
  if (tabBtn) bootstrap.Tab.getOrCreateInstance(tabBtn).show();
});

async function loadApis() {
  apisCache = await api('/api/apis');
  renderApisTable();
  renderModelsTable();
  fillSyncModelSelect();
  fillApiModelSelect();
}

document.getElementById('btn-refresh-apis').addEventListener('click', () =>
  loadApis().catch((e) => toast(e.message, 'danger'))
);

const apisPageSizeEl = document.getElementById('apis-page-size');
if (apisPageSizeEl) {
  apisPageSizeEl.addEventListener('change', () => {
    apisPagerState.pageSize = Number(apisPageSizeEl.value) || 20;
    apisPagerState.page = 1;
    renderApisTable();
  });
}
document.getElementById('apis-prev')?.addEventListener('click', () => {
  if (apisPagerState.page > 1) {
    apisPagerState.page -= 1;
    renderApisTable();
  }
});
document.getElementById('apis-next')?.addEventListener('click', () => {
  if (apisPagerState.page < maxApisPage()) {
    apisPagerState.page += 1;
    renderApisTable();
  }
});

document.getElementById('btn-sync-model-apis').addEventListener('click', async () => {
  const sel = document.getElementById('sync-model-select');
  const mid = sel?.value;
  if (!mid) {
    toast('请先选择已发布模型', 'warning');
    return;
  }
  try {
    await api(`/api/models/${mid}/sync-generated-apis`, { method: 'POST', body: {} });
    toast('已同步 CRUD API');
    await refreshWorkspace();
  } catch (e) {
    toast(e.message, 'danger');
  }
});

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

/** ---------- 表数据（模型已发布） ---------- */
const tableDataState = {
  model: null,
  page: 1,
  pageSize: 20,
  total: 0,
  items: []
};

function setTableDataError(msg) {
  const el = document.getElementById('table-data-error');
  if (!msg) {
    el.textContent = '';
    el.classList.add('d-none');
  } else {
    el.textContent = msg;
    el.classList.remove('d-none');
  }
}

function tableDataColumns(model) {
  const names = (model.fields || []).map((f) => f.name);
  return ['id', ...names, 'created_at', 'updated_at'];
}

function openTableDataDialog(model) {
  tableDataState.model = model;
  tableDataState.page = 1;
  tableDataState.pageSize = Number(document.getElementById('table-page-size').value) || 20;
  document.getElementById('modalTableDataTitle').textContent = `表数据 · ${model.displayName || model.name}（${model.tableName}）`;
  setTableDataError('');
  showModal('modalTableData');
  loadTableDataPage().catch((e) => setTableDataError(e.message));
}

function maxTablePage() {
  const { total, pageSize } = tableDataState;
  return Math.max(1, Math.ceil(total / pageSize) || 1);
}

async function loadTableDataPage() {
  setTableDataError('');
  const m = tableDataState.model;
  if (!m) return;

  async function fetchPage() {
    const offset = (tableDataState.page - 1) * tableDataState.pageSize;
    const q = new URLSearchParams({
      limit: String(tableDataState.pageSize),
      offset: String(offset),
      includeTotal: '1'
    });
    return api(`/api/data/${encodeURIComponent(m.name)}?${q}`);
  }

  let data = await fetchPage();
  tableDataState.total = data.total ?? 0;
  tableDataState.items = data.items ?? [];
  const max = maxTablePage();
  if (tableDataState.page > max) {
    tableDataState.page = max;
    data = await fetchPage();
    tableDataState.total = data.total ?? 0;
    tableDataState.items = data.items ?? [];
  }
  renderTableDataGrid();
}

function renderTableDataGrid() {
  const m = tableDataState.model;
  const cols = tableDataColumns(m);
  const head = document.getElementById('table-data-head');
  const body = document.getElementById('table-data-body');
  const info = document.getElementById('table-pager-info');
  head.innerHTML = '';
  body.innerHTML = '';
  const hr = document.createElement('tr');
  for (const c of cols) {
    const th = document.createElement('th');
    th.textContent = c;
    hr.appendChild(th);
  }
  const thAct = document.createElement('th');
  thAct.textContent = '操作';
  hr.appendChild(thAct);
  head.appendChild(hr);

  for (const row of tableDataState.items) {
    const tr = document.createElement('tr');
    for (const c of cols) {
      const td = document.createElement('td');
      td.className = 'cell-truncate';
      let v = row[c];
      if (v !== null && typeof v === 'object') v = JSON.stringify(v);
      else if (v === null || v === undefined) v = '';
      else v = String(v);
      td.textContent = v;
      td.title = v.length > 40 ? v : '';
      tr.appendChild(td);
    }
    const tdOp = document.createElement('td');
    const bEdit = document.createElement('button');
    bEdit.type = 'button';
    bEdit.className = 'btn btn-sm btn-outline-primary me-1';
    bEdit.textContent = '编辑';
    bEdit.addEventListener('click', () => openRowDataDialog('edit', row));
    const bDel = document.createElement('button');
    bDel.type = 'button';
    bDel.className = 'btn btn-sm btn-outline-danger';
    bDel.textContent = '删除';
    bDel.addEventListener('click', () => deleteTableRow(row));
    tdOp.appendChild(bEdit);
    tdOp.appendChild(bDel);
    tr.appendChild(tdOp);
    body.appendChild(tr);
  }

  const { page, pageSize, total } = tableDataState;
  const max = maxTablePage();
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  info.textContent = `共 ${total} 条 · 第 ${page} / ${max} 页 · 本页 ${from}–${to}`;
  document.getElementById('table-prev').disabled = page <= 1;
  document.getElementById('table-next').disabled = page >= max;
}

function collectRowPayload(model, mode) {
  const payload = {};
  for (const f of model.fields || []) {
    const el = document.getElementById(`row-field-${f.name}`);
    if (!el) continue;
    const t = (f.type || 'string').toLowerCase();
    if (t === 'boolean' || t === 'bool') {
      payload[f.name] = el.checked;
      continue;
    }
    if (t === 'json') {
      const raw = el.value.trim();
      if (raw === '') {
        if (!f.required && mode === 'create') continue;
        payload[f.name] = null;
        continue;
      }
      try {
        payload[f.name] = JSON.parse(raw);
      } catch {
        throw new Error(`字段「${f.name}」不是合法 JSON`);
      }
      continue;
    }
    const s = el.value.trim();
    if (s === '' && !f.required && mode === 'create') continue;
    if (t === 'integer' || t === 'int') {
      if (s === '') {
        payload[f.name] = null;
        continue;
      }
      const n = parseInt(s, 10);
      if (Number.isNaN(n)) throw new Error(`字段「${f.name}」需为整数`);
      payload[f.name] = n;
      continue;
    }
    if (t === 'number' || t === 'float') {
      if (s === '') {
        payload[f.name] = null;
        continue;
      }
      const n = Number(s);
      if (Number.isNaN(n)) throw new Error(`字段「${f.name}」需为数字`);
      payload[f.name] = n;
      continue;
    }
    payload[f.name] = s === '' ? null : el.value;
  }
  return payload;
}

function buildRowFieldEditors(container, model, mode, row) {
  container.innerHTML = '';
  if (mode === 'edit' && row) {
    const hid = document.createElement('input');
    hid.type = 'hidden';
    hid.id = 'row-edit-pk';
    hid.value = row.id ?? '';
    container.appendChild(hid);
    const wrap = document.createElement('div');
    wrap.className = 'mb-3';
    wrap.innerHTML = `<label class="form-label">id</label><input type="text" class="form-control" readonly value="${escapeAttr(String(row.id ?? ''))}" />`;
    container.appendChild(wrap);
  }

  for (const f of model.fields || []) {
    const wrap = document.createElement('div');
    wrap.className = 'mb-3';
    const cap = document.createElement('label');
    cap.className = 'form-label';
    cap.textContent = f.name + (f.required ? ' *' : '');
    const t = (f.type || 'string').toLowerCase();
    const val = row ? row[f.name] : f.default;
    wrap.appendChild(cap);
    if (t === 'boolean' || t === 'bool') {
      const div = document.createElement('div');
      div.className = 'form-check';
      div.innerHTML = `<input class="form-check-input" type="checkbox" id="row-field-${f.name}" ${val ? 'checked' : ''} /><label class="form-check-label" for="row-field-${f.name}">是</label>`;
      wrap.appendChild(div);
    } else if (t === 'text' || t === 'json') {
      const ta = document.createElement('textarea');
      ta.id = `row-field-${f.name}`;
      ta.className = 'form-control font-monospace small';
      ta.rows = t === 'json' ? 5 : 3;
      ta.textContent =
        t === 'json'
          ? val !== null && val !== undefined && typeof val === 'object'
            ? JSON.stringify(val, null, 2)
            : String(val ?? '')
          : val == null
            ? ''
            : String(val);
      wrap.appendChild(ta);
    } else {
      const inp = document.createElement('input');
      inp.id = `row-field-${f.name}`;
      inp.className = 'form-control';
      if (t === 'integer' || t === 'int') inp.type = 'number';
      else if (t === 'number' || t === 'float') inp.type = 'number';
      else inp.type = 'text';
      inp.value = val == null ? '' : String(val);
      wrap.appendChild(inp);
    }
    container.appendChild(wrap);
  }

  if (mode === 'edit' && row) {
    for (const name of ['created_at', 'updated_at']) {
      const w = document.createElement('div');
      w.className = 'mb-3';
      w.innerHTML = `<label class="form-label">${name}</label><input type="text" class="form-control" readonly value="${escapeAttr(String(row[name] ?? ''))}" />`;
      container.appendChild(w);
    }
  }
}

function openRowDataDialog(mode, row = null) {
  const m = tableDataState.model;
  if (!m) return;
  document.getElementById('row-edit-mode').value = mode;
  document.getElementById('row-modal-title').textContent = mode === 'create' ? '新增行' : '编辑行';
  document.getElementById('row-error').textContent = '';
  buildRowFieldEditors(document.getElementById('row-fields-container'), m, mode, row);
  showModal('modalRowData');
}

async function deleteTableRow(row) {
  const m = tableDataState.model;
  if (!m || !row?.id) return;
  if (!confirm(`确定删除该行？id=${row.id}`)) return;
  try {
    await api(`/api/data/${encodeURIComponent(m.name)}/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
    await loadTableDataPage();
  } catch (e) {
    setTableDataError(e.message);
  }
}

document.getElementById('table-page-size').addEventListener('change', () => {
  tableDataState.pageSize = Number(document.getElementById('table-page-size').value) || 20;
  tableDataState.page = 1;
  loadTableDataPage().catch((e) => setTableDataError(e.message));
});

document.getElementById('table-prev').addEventListener('click', () => {
  if (tableDataState.page > 1) {
    tableDataState.page -= 1;
    loadTableDataPage().catch((e) => setTableDataError(e.message));
  }
});

document.getElementById('table-next').addEventListener('click', () => {
  if (tableDataState.page < maxTablePage()) {
    tableDataState.page += 1;
    loadTableDataPage().catch((e) => setTableDataError(e.message));
  }
});

document.getElementById('table-refresh').addEventListener('click', () => {
  loadTableDataPage().catch((e) => setTableDataError(e.message));
});

document.getElementById('table-add-row').addEventListener('click', () => openRowDataDialog('create'));

document.getElementById('form-row-data').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('row-error');
  err.textContent = '';
  const m = tableDataState.model;
  const mode = document.getElementById('row-edit-mode').value;
  if (!m) return;
  let payload;
  try {
    payload = collectRowPayload(m, mode);
  } catch (ex) {
    err.textContent = ex.message;
    return;
  }
  try {
    if (mode === 'create') {
      await api(`/api/data/${encodeURIComponent(m.name)}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    } else {
      const pk = document.getElementById('row-edit-pk');
      const id = pk?.value?.trim();
      if (!id) {
        err.textContent = '缺少行 id';
        return;
      }
      await api(`/api/data/${encodeURIComponent(m.name)}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }
    hideModal('modalRowData');
    await loadTableDataPage();
  } catch (ex) {
    err.textContent = ex.message;
  }
});

/** 顶栏折叠菜单：选页后收起，避免挡住主内容（仅 md 以下） */
document.querySelectorAll('#mainTabs button[data-bs-toggle="tab"]').forEach((el) => {
  el.addEventListener('shown.bs.tab', () => {
    if (!window.matchMedia('(max-width: 767.98px)').matches) return;
    const col = document.getElementById('appMainNav');
    const inst = col && bootstrap.Collapse.getInstance(col);
    if (inst) inst.hide();
  });
});

setOrchestrationListToast((msg, kind) => toast(msg, kind === 'err' ? 'danger' : 'success'));

mountOrchestrationList();

document.getElementById('tab-orch-btn')?.addEventListener('shown.bs.tab', () => {
  loadOrchestrationList().catch((e) => toast(e.message, 'danger'));
});

document.getElementById('btn-goto-orch-tab')?.addEventListener('click', (e) => {
  e.preventDefault();
  const tabBtn = document.getElementById('tab-orch-btn');
  if (tabBtn) bootstrap.Tab.getOrCreateInstance(tabBtn).show();
});

if (window.location.hash === '#orch') {
  const tabBtn = document.getElementById('tab-orch-btn');
  if (tabBtn) queueMicrotask(() => bootstrap.Tab.getOrCreateInstance(tabBtn).show());
}

refreshWorkspace().catch((e) => console.error(e));
