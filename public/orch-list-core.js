import { api } from './api-client.js';

let orchCache = [];
let toastFn = (msg, kind) => {
  console[kind === 'err' ? 'error' : 'log'](msg);
};

/** @param {(msg: string, kind?: 'ok'|'err') => void} fn */
export function setOrchestrationListToast(fn) {
  toastFn = fn;
}

function toast(msg, kind = 'ok') {
  toastFn(msg, kind);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function goOrchestrationCanvasPage(query) {
  const u = new URL('orchestrator-canvas.html', window.location.href);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      u.searchParams.set(k, v);
    }
  }
  window.location.href = u.toString();
}

function useBootstrapOrchModal() {
  return !!document.getElementById('modalOrchJson');
}

function openOrchDialog(o = null) {
  const stepsEl = document.getElementById('orch-steps');
  document.getElementById('dlg-orch-title').textContent = o ? '编辑编排（JSON）' : '新建编排（JSON）';
  document.getElementById('orch-edit-id').value = o?.id || '';
  document.getElementById('orch-name').value = o?.name || '';
  document.getElementById('orch-desc').value = o?.description || '';
  document.getElementById('orch-path').value = o?.outputPath || '/api/flow/demo';
  document.getElementById('orch-method').value = o?.method || 'POST';
  if (o?.workflowMode) {
    stepsEl.value = '[]';
    stepsEl.readOnly = true;
    stepsEl.title = '画布类编排请在「画布」进入画布编辑页修改';
  } else {
    stepsEl.readOnly = false;
    stepsEl.title = '';
    stepsEl.value = o
      ? JSON.stringify(o.steps, null, 2)
      : '[\n  { "modelName": "Product", "op": "list" }\n]';
  }
  document.getElementById('orch-error').textContent = '';

  if (useBootstrapOrchModal()) {
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalOrchJson')).show();
  } else {
    document.getElementById('dlg-orch')?.showModal();
  }
}

function closeOrchDialog() {
  if (useBootstrapOrchModal()) {
    bootstrap.Modal.getInstance(document.getElementById('modalOrchJson'))?.hide();
  } else {
    document.getElementById('dlg-orch')?.close();
  }
}

export function renderOrchestrationList() {
  const el = document.getElementById('orch-list');
  if (!el) return;

  if (!orchCache.length) {
    el.innerHTML = '<p class="text-muted text-center py-4 mb-0">暂无编排</p>';
    return;
  }

  const rows = orchCache
    .map((o) => {
      const modeBadge = o.workflowMode
        ? '<span class="badge text-bg-primary">画布</span>'
        : '<span class="badge text-bg-secondary">JSON</span>';
      return `<tr data-orch-id="${escapeHtml(o.id)}">
      <td>${escapeHtml(o.name)} ${modeBadge}</td>
      <td><code class="small">${escapeHtml(o.method)}</code></td>
      <td class="text-break"><code class="small">${escapeHtml(o.outputPath)}</code></td>
      <td class="text-nowrap"></td>
    </tr>`;
    })
    .join('');

  el.innerHTML = `
    <div class="table-responsive border rounded">
      <table class="table table-hover table-sm align-middle mb-0">
        <thead class="table-light">
          <tr>
            <th>名称</th>
            <th>方法</th>
            <th>对外路径</th>
            <th style="min-width: 220px">操作</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  el.querySelectorAll('tbody tr').forEach((tr) => {
    const id = tr.dataset.orchId;
    const o = orchCache.find((x) => x.id === id);
    if (!o) return;
    const cell = tr.querySelector('td:last-child');
    const addBtn = (cls, label, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-sm ${cls} me-1 mb-1`;
      b.textContent = label;
      b.addEventListener('click', onClick);
      cell.appendChild(b);
    };
    addBtn('btn-outline-primary', '画布', () => goOrchestrationCanvasPage({ canvas: o.id }));
    addBtn('btn-outline-secondary', '试运行', async () => {
      try {
        const r = await api(`/api/orchestrations/${o.id}/run`, { method: 'POST', body: '{}' });
        alert(JSON.stringify(r, null, 2));
      } catch (e) {
        toast(e.message, 'err');
      }
    });
    addBtn('btn-outline-secondary', 'JSON', () => openOrchDialog(o));
    addBtn('btn-outline-danger', '删除', async () => {
      if (!confirm('删除该编排？')) return;
      try {
        await api(`/api/orchestrations/${o.id}`, { method: 'DELETE' });
        toast('已删除', 'ok');
        await loadOrchestrationList();
      } catch (e) {
        toast(e.message, 'err');
      }
    });
  });
}

export async function loadOrchestrationList() {
  if (!document.getElementById('orch-list')) return;
  orchCache = await api('/api/orchestrations');
  renderOrchestrationList();
}

let mounted = false;

export function mountOrchestrationList() {
  if (mounted || !document.getElementById('orch-list')) return;
  mounted = true;

  document.getElementById('btn-new-orch-canvas')?.addEventListener('click', () =>
    goOrchestrationCanvasPage({ new: 'canvas' })
  );
  document.getElementById('btn-new-orch')?.addEventListener('click', () => openOrchDialog(null));
  document.getElementById('btn-orch-refresh')?.addEventListener('click', () =>
    loadOrchestrationList().catch((e) => toast(e.message, 'err'))
  );

  document.getElementById('form-orch')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('orch-error');
    err.textContent = '';
    let steps;
    try {
      steps = JSON.parse(document.getElementById('orch-steps').value);
    } catch {
      err.textContent = '步骤 JSON 格式无效';
      return;
    }
    const id = document.getElementById('orch-edit-id').value;
    const existing = id ? orchCache.find((x) => x.id === id) : null;
    if (!Array.isArray(steps)) {
      err.textContent = 'steps 必须是数组';
      return;
    }
    if (!id && !steps.length) {
      err.textContent = '新建 JSON 时 steps 不能为空，请用「新建（画布）」';
      return;
    }
    if (id && !existing?.workflowMode && !steps.length) {
      err.textContent = 'JSON 编排 steps 不能为空';
      return;
    }
    const payload = {
      name: document.getElementById('orch-name').value.trim(),
      description: document.getElementById('orch-desc').value.trim(),
      outputPath: document.getElementById('orch-path').value.trim(),
      method: document.getElementById('orch-method').value,
      steps
    };
    try {
      if (id) {
        await api(`/api/orchestrations/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api('/api/orchestrations', { method: 'POST', body: JSON.stringify(payload) });
      }
      closeOrchDialog();
      toast('已保存', 'ok');
      await loadOrchestrationList();
    } catch (ex) {
      err.textContent = ex.message;
      toast(ex.message, 'err');
    }
  });
}
