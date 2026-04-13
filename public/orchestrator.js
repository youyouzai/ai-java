import { api } from './api-client.js';
import { openWorkflowCanvas } from './workflow-canvas.js';

let orchCache = [];
let modelsCache = [];

function toast(msg, kind = 'ok') {
  const el = document.getElementById('orch-toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `orch-toast orch-toast--${kind}`;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => {
    el.classList.add('hidden');
  }, 4200);
}

async function loadModels() {
  modelsCache = await api('/api/models');
}

async function loadOrchestrations() {
  orchCache = await api('/api/orchestrations');
  renderOrch();
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderOrch() {
  const el = document.getElementById('orch-list');
  if (!orchCache.length) {
    el.innerHTML =
      '<div class="card orch-empty"><p class="hint">暂无编排。点击上方 <strong>新建（画布）</strong> 展开编辑器，或 <strong>新建（JSON）</strong> 写步骤数组。</p></div>';
    return;
  }

  const rows = orchCache
    .map((o) => {
      const modeBadge = o.workflowMode
        ? '<span class="badge ok">画布</span>'
        : '<span class="badge draft">JSON</span>';
      return `<tr data-orch-id="${escapeHtml(o.id)}">
      <td><strong>${escapeHtml(o.name)}</strong> ${modeBadge}</td>
      <td><code class="orch-mono">${escapeHtml(o.method)}</code></td>
      <td><code class="orch-mono orch-path">${escapeHtml(o.outputPath)}</code></td>
      <td class="orch-actions-cell"></td>
    </tr>`;
    })
    .join('');

  el.innerHTML = `
    <div class="table-wrap orch-table-wrap">
      <table class="data-table orch-table">
        <thead>
          <tr>
            <th>名称</th>
            <th>方法</th>
            <th>对外路径</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  el.querySelectorAll('tbody tr').forEach((tr) => {
    const id = tr.dataset.orchId;
    const o = orchCache.find((x) => x.id === id);
    if (!o) return;
    const cell = tr.querySelector('.orch-actions-cell');
    const wrap = document.createElement('div');
    wrap.className = 'orch-inline-actions';

    const b1 = document.createElement('button');
    b1.type = 'button';
    b1.className = 'btn sm primary';
    b1.textContent = '画布';
    b1.title = '画布编辑';
    b1.addEventListener('click', () =>
      openWorkflowCanvas({
        request: api,
        orch: o,
        models: modelsCache,
        toast,
        onSaved: () => loadOrchestrations()
      })
    );

    const b2 = document.createElement('button');
    b2.type = 'button';
    b2.className = 'btn sm';
    b2.textContent = '试运行';
    b2.addEventListener('click', async () => {
      try {
        const r = await api(`/api/orchestrations/${o.id}/run`, { method: 'POST', body: '{}' });
        alert(JSON.stringify(r, null, 2));
      } catch (e) {
        toast(e.message, 'err');
      }
    });

    const b3 = document.createElement('button');
    b3.type = 'button';
    b3.className = 'btn sm';
    b3.textContent = 'JSON';
    b3.addEventListener('click', () => openOrchDialog(o));

    const b4 = document.createElement('button');
    b4.type = 'button';
    b4.className = 'btn sm danger';
    b4.textContent = '删除';
    b4.addEventListener('click', async () => {
      if (!confirm('删除该编排？')) return;
      try {
        await api(`/api/orchestrations/${o.id}`, { method: 'DELETE' });
        toast('已删除', 'ok');
        await loadOrchestrations();
      } catch (e) {
        toast(e.message, 'err');
      }
    });

    wrap.append(b1, b2, b3, b4);
    cell.appendChild(wrap);
  });
}

function openOrchDialog(o = null) {
  const dlg = document.getElementById('dlg-orch');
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
    stepsEl.title = '画布编排请在列表中点「画布」';
  } else {
    stepsEl.readOnly = false;
    stepsEl.title = '';
    stepsEl.value = o
      ? JSON.stringify(o.steps, null, 2)
      : '[\n  { "modelName": "Product", "op": "list" }\n]';
  }
  document.getElementById('orch-error').textContent = '';
  dlg.showModal();
}

document.getElementById('btn-new-orch-canvas').addEventListener('click', () =>
  openWorkflowCanvas({
    request: api,
    orch: null,
    models: modelsCache,
    toast,
    onSaved: () => loadOrchestrations()
  })
);

document.getElementById('btn-new-orch').addEventListener('click', () => openOrchDialog(null));

document.getElementById('btn-orch-refresh').addEventListener('click', () =>
  loadOrchestrations().catch((e) => toast(e.message, 'err'))
);

document.getElementById('orch-cancel').addEventListener('click', () => document.getElementById('dlg-orch').close());

document.getElementById('form-orch').addEventListener('submit', async (e) => {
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
    document.getElementById('dlg-orch').close();
    toast('已保存', 'ok');
    await loadOrchestrations();
  } catch (e) {
    err.textContent = e.message;
    toast(e.message, 'err');
  }
});

loadModels().catch((e) => toast(e.message, 'err'));
loadOrchestrations().catch((e) => toast(e.message, 'err'));
