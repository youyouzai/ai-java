/**
 * Drawflow 画布：必须在可见容器内初始化（见 openWorkflowPanel）。
 */

function readNode(editor, id) {
  const exp = editor.export();
  const home = exp.drawflow?.Home?.data;
  if (!home) return null;
  return home[id] ?? home[String(id)];
}

function updateNodeData(editor, id, data) {
  if (typeof editor.updateNodeDataFromId === 'function') {
    editor.updateNodeDataFromId(id, data);
    return;
  }
  const n = readNode(editor, id);
  if (n) Object.assign(n.data, data);
}

/** 与后端一致的节点计数（用于保存前校验） */
function countNodesInExport(ex) {
  const home = ex?.drawflow?.Home?.data;
  if (!home || typeof home !== 'object') return 0;
  return Object.keys(home).length;
}

function normalizeExport(editor) {
  let ex = editor.export();
  if (typeof ex === 'string') {
    try {
      ex = JSON.parse(ex);
    } catch {
      throw new Error('画布导出格式异常，请尝试刷新页面');
    }
  }
  return ex;
}

let editor = null;
let selectedNodeId = null;
let requestFn = async () => {
  throw new Error('request 未初始化');
};
let editorEventsBound = false;

function nodeHtml(title, subtitle = '') {
  return `<div class="wf-node-card"><strong>${title}</strong>${subtitle ? `<br/><small>${subtitle}</small>` : ''}</div>`;
}

function addNode(type) {
  if (!editor) return;
  const x = 80 + Math.random() * 120;
  const y = 60 + Math.random() * 100;
  switch (type) {
    case 'start':
      editor.addNode('start', 0, 1, x, y, 'wf-node-start', {}, nodeHtml('开始', '请求体 body'));
      break;
    case 'model':
      editor.addNode(
        'model',
        1,
        1,
        x,
        y,
        'wf-node-model',
        { modelName: '', op: 'list', id: '', body: '', limit: '', offset: '' },
        nodeHtml('模型', 'CRUD')
      );
      break;
    case 'http':
      editor.addNode(
        'http',
        1,
        1,
        x,
        y,
        'wf-node-http',
        { url: '', method: 'GET', headers: '{}', body: '' },
        nodeHtml('HTTP', '外部请求')
      );
      break;
    case 'code':
      editor.addNode(
        'code',
        1,
        1,
        x,
        y,
        'wf-node-code',
        { code: 'return input;\n' },
        nodeHtml('JS 代码', '需 return')
      );
      break;
    case 'transform':
      editor.addNode(
        'transform',
        1,
        1,
        x,
        y,
        'wf-node-transform',
        { template: '{{input}}' },
        nodeHtml('映射', '模板 / JSON')
      );
      break;
    case 'sql':
      editor.addNode(
        'sql',
        1,
        1,
        x,
        y,
        'wf-node-sql',
        { sql: 'SELECT 1 AS ok' },
        nodeHtml('SQL', '查询 / DML')
      );
      break;
    default:
      break;
  }
}

function wirePropsForm(body, nodeId, readPatch) {
  const apply = () => {
    const cur = readNode(editor, nodeId)?.data || {};
    const patch = readPatch(body);
    updateNodeData(editor, nodeId, { ...cur, ...patch });
  };
  body.querySelectorAll('[data-field]').forEach((el) => {
    el.addEventListener('input', apply);
    el.addEventListener('change', apply);
  });
}

function renderProps() {
  const body = document.getElementById('wf-props-body');
  if (!body) return;
  if (selectedNodeId == null) {
    body.innerHTML = '<p class="hint mb-0 text-muted small">—</p>';
    return;
  }
  const node = readNode(editor, selectedNodeId);
  if (!node) {
    body.innerHTML = '<p class="hint mb-0 text-muted small">—</p>';
    return;
  }
  const type = node.name;
  const d = { ...(node.data || {}) };
  const id = selectedNodeId;

  if (type === 'start') {
    body.innerHTML = '<p class="hint mb-0 text-muted small">—</p>';
    return;
  }

  if (type === 'model') {
    body.innerHTML = `<label>模型 name <input data-field="modelName" class="wf-inp" list="wf-model-list" placeholder="Product" /></label>
       <label>操作 <select data-field="op">
         <option value="list">list</option><option value="get">get</option><option value="create">create</option>
         <option value="update">update</option><option value="delete">delete</option>
       </select></label>
       <label>id 模板 <input data-field="id" placeholder="{{body.id}}" class="wf-inp"/></label>
       <label>body 模板 (JSON) <textarea data-field="body" rows="3" class="wf-ta"></textarea></label>
       <label>limit <input data-field="limit" class="wf-inp" placeholder="100"/></label>
       <label>offset <input data-field="offset" class="wf-inp" placeholder="0"/></label>`;
    body.querySelectorAll('[data-field]').forEach((el) => {
      const f = el.dataset.field;
      el.value = d[f] != null ? String(d[f]) : '';
    });
    const sel = body.querySelector('[data-field="op"]');
    if (sel && d.op) sel.value = d.op;
    wirePropsForm(body, id, (root) => {
      const o = {};
      root.querySelectorAll('[data-field]').forEach((el) => {
        o[el.dataset.field] = el.value;
      });
      return o;
    });
    return;
  }

  if (type === 'http') {
    body.innerHTML = `<label>URL <input data-field="url" class="wf-inp" placeholder="https://..."/></label>
       <label>方法 <select data-field="method"><option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option></select></label>
       <label>Headers (JSON) <textarea data-field="headers" rows="2" class="wf-ta"></textarea></label>
       <label>Body 模板 <textarea data-field="body" rows="3" class="wf-ta"></textarea></label>`;
    body.querySelectorAll('[data-field]').forEach((el) => {
      el.value = d[el.dataset.field] != null ? String(d[el.dataset.field]) : '';
    });
    const ms = body.querySelector('[data-field="method"]');
    if (ms && d.method) ms.value = d.method;
    wirePropsForm(body, id, (root) => {
      const o = {};
      root.querySelectorAll('[data-field]').forEach((el) => {
        o[el.dataset.field] = el.value;
      });
      return o;
    });
    return;
  }

  if (type === 'code') {
    body.innerHTML = `<label>JavaScript <textarea data-field="code" rows="14" class="wf-ta wf-code"></textarea></label>`;
    body.querySelector('[data-field="code"]').value = d.code != null ? String(d.code) : 'return input;\n';
    wirePropsForm(body, id, (root) => ({
      code: root.querySelector('[data-field="code"]').value
    }));
    return;
  }

  if (type === 'transform') {
    const tplStr =
      typeof d.template === 'object' && d.template !== null
        ? JSON.stringify(d.template, null, 2)
        : d.template != null
          ? String(d.template)
          : '{{input}}';
    body.innerHTML = `<label>模板 <textarea data-field="template" rows="8" class="wf-ta"></textarea></label>`;
    body.querySelector('[data-field="template"]').value = tplStr;
    wirePropsForm(body, id, (root) => {
      const raw = root.querySelector('[data-field="template"]').value.trim();
      let template;
      try {
        template = JSON.parse(raw);
      } catch {
        template = raw;
      }
      return { template };
    });
    return;
  }

  if (type === 'sql') {
    body.innerHTML = `<label>SQL <textarea data-field="sql" rows="10" class="wf-ta wf-code" placeholder="SELECT …"></textarea></label>`;
    body.querySelector('[data-field="sql"]').value = d.sql != null ? String(d.sql) : '';
    wirePropsForm(body, id, (root) => ({
      sql: root.querySelector('[data-field="sql"]').value
    }));
    return;
  }

  body.innerHTML = `<p class="hint mb-0 text-muted small">${escapeHtml(type)}</p>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function bindEditorEvents(host) {
  if (editorEventsBound) return;
  editorEventsBound = true;
  if (typeof editor.on === 'function') {
    editor.on('nodeSelected', (id) => {
      selectedNodeId = id;
      renderProps();
    });
    editor.on('nodeUnselected', () => {
      selectedNodeId = null;
      renderProps();
    });
  } else {
    host.addEventListener(
      'click',
      (e) => {
        const nodeEl = e.target.closest('.drawflow-node');
        if (!nodeEl?.id?.startsWith('node-')) {
          selectedNodeId = null;
          renderProps();
          return;
        }
        const nid = nodeEl.id.slice('node-'.length);
        selectedNodeId = /^\d+$/.test(nid) ? parseInt(nid, 10) : nid;
        renderProps();
      },
      true
    );
  }
}

/**
 * 在面板已显示、布局稳定后创建或刷新 Drawflow
 */
async function ensureEditorAfterVisible() {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const host = document.getElementById('drawflow');
  if (!host) return false;
  const Drawflow = window.Drawflow;
  if (!Drawflow) return false;

  if (editor) {
    if (typeof editor.zoom_refresh === 'function') editor.zoom_refresh();
    return true;
  }

  editor = new Drawflow(host);
  editor.reroute = true;
  editor.start();
  bindEditorEvents(host);
  return true;
}

function fillModelDatalist(models) {
  let dl = document.getElementById('wf-model-list');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'wf-model-list';
    document.body.appendChild(dl);
  }
  dl.innerHTML = (models || [])
    .map((m) => `<option value="${escapeHtml(m.name)}"></option>`)
    .join('');
}

function setWfStatus(msg, kind) {
  const el = document.getElementById('wf-status');
  if (!el) return;
  el.textContent = msg || '';
  el.classList.remove('wf-status--ok', 'wf-status--err', 'wf-status--pending');
  if (kind) el.classList.add(`wf-status--${kind}`);
}

function showWorkflowPanel(show) {
  const panel = document.getElementById('workflow-panel');
  if (!panel) return;
  panel.classList.toggle('hidden', !show);
}

/**
 * @param {{ request: Function, orch: object | null, models: object[], onSaved?: Function, toast?: Function }} opts
 */
export async function openWorkflowCanvas(opts) {
  requestFn = opts.request;
  const panel = document.getElementById('workflow-panel');
  const titleEl = document.getElementById('workflow-panel-title');
  if (!panel) {
    alert('页面缺少画布区域 #workflow-panel');
    return;
  }

  showWorkflowPanel(true);
  if (titleEl) titleEl.textContent = opts.orch?.id ? '编辑' : '新建';
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  const ok = await ensureEditorAfterVisible();
  if (!ok || !editor) {
    alert('Drawflow 未能初始化，请确认网络可加载脚本后刷新页面');
    return;
  }

  fillModelDatalist(opts.models || []);

  const nameEl = document.getElementById('wf-name');
  const pathEl = document.getElementById('wf-path');
  const methodEl = document.getElementById('wf-method');
  const saveBtn = document.getElementById('wf-save');
  let editingId = null;

  if (opts.orch?.id) {
    setWfStatus('正在加载…', 'pending');
    try {
      const full = await requestFn(`/api/orchestrations/${opts.orch.id}`);
      editingId = full.id;
      nameEl.value = full.name || '';
      pathEl.value = full.outputPath || '';
      methodEl.value = full.method || 'POST';
      editor.clear();
      if (full.workflow) {
        editor.import(full.workflow);
      }
      setWfStatus('已加载', 'ok');
    } catch (e) {
      setWfStatus(e.message || '加载失败', 'err');
      opts.toast?.(e.message || '加载失败', 'err');
    }
  } else {
    editingId = null;
    nameEl.value = '';
    pathEl.value = '/api/flow/myflow';
    methodEl.value = 'POST';
    editor.clear();
    addNode('start');
    setWfStatus('已添加开始节点', 'ok');
  }

  selectedNodeId = null;
  renderProps();

  if (typeof editor.zoom_refresh === 'function') {
    setTimeout(() => editor.zoom_refresh(), 100);
  }

  const onSave = async () => {
    const name = nameEl.value.trim();
    const outputPath = pathEl.value.trim();
    const method = methodEl.value;
    if (!name || !outputPath) {
      setWfStatus('请填写名称与路径', 'err');
      opts.toast?.('请填写名称与对外路径', 'err');
      return;
    }
    let exported;
    try {
      exported = normalizeExport(editor);
    } catch (e) {
      setWfStatus(e.message, 'err');
      opts.toast?.(e.message, 'err');
      return;
    }
    const n = countNodesInExport(exported);
    if (n < 1) {
      setWfStatus('画布为空', 'err');
      opts.toast?.('画布为空，无法保存', 'err');
      return;
    }
    const payload = {
      name,
      description: '',
      outputPath,
      method,
      steps: [],
      workflow: exported
    };
    saveBtn.disabled = true;
    setWfStatus('正在保存…', 'pending');
    try {
      if (editingId) {
        await requestFn(`/api/orchestrations/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      } else {
        const created = await requestFn('/api/orchestrations', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        if (created?.id) editingId = created.id;
      }
      setWfStatus('已保存', 'ok');
      opts.toast?.('编排已保存', 'ok');
      await opts.onSaved?.();
    } catch (e) {
      const msg = e.message || String(e);
      setWfStatus(msg, 'err');
      opts.toast?.(msg, 'err');
    } finally {
      saveBtn.disabled = false;
    }
  };

  saveBtn.onclick = () => onSave();
}

function wireCloseAndZoom() {
  document.getElementById('wf-close')?.addEventListener('click', () => {
    if (document.body.classList.contains('page-orchestrator-canvas')) {
      window.location.href = new URL('/#orch', window.location.origin).href;
      return;
    }
    showWorkflowPanel(false);
    setWfStatus('');
    selectedNodeId = null;
    const body = document.getElementById('wf-props-body');
    if (body) body.innerHTML = '<p class="hint mb-0 text-muted small">—</p>';
  });

  document.getElementById('wf-zoom-in')?.addEventListener('click', () => {
    if (!editor) return;
    if (typeof editor.zoom_in === 'function') editor.zoom_in();
    else {
      editor.zoom = Math.min(1.6, (editor.zoom || 1) + 0.1);
      editor.zoom_refresh();
    }
  });
  document.getElementById('wf-zoom-out')?.addEventListener('click', () => {
    if (!editor) return;
    if (typeof editor.zoom_out === 'function') editor.zoom_out();
    else {
      editor.zoom = Math.max(0.3, (editor.zoom || 1) - 0.1);
      editor.zoom_refresh();
    }
  });
  document.getElementById('wf-clear')?.addEventListener('click', () => {
    if (!editor) return;
    if (confirm('清空画布？')) {
      editor.clear();
      selectedNodeId = null;
      renderProps();
    }
  });
}

document.querySelectorAll('.wf-palette-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    addNode(btn.dataset.add);
  });
});

wireCloseAndZoom();

/** 容器尺寸变化后刷新 Drawflow（全屏画布页 resize 用） */
export function refreshWorkflowEditorViewport() {
  if (editor && typeof editor.zoom_refresh === 'function') {
    requestAnimationFrame(() => editor.zoom_refresh());
  }
}
