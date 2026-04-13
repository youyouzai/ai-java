import { api } from './api-client.js';
import { openWorkflowCanvas, refreshWorkflowEditorViewport } from './workflow-canvas.js';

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

function stripQueryParams(keys) {
  const u = new URL(window.location.href);
  let changed = false;
  for (const k of keys) {
    if (u.searchParams.has(k)) {
      u.searchParams.delete(k);
      changed = true;
    }
  }
  if (!changed) return;
  const qs = u.searchParams.toString();
  window.history.replaceState({}, '', u.pathname + (qs ? `?${qs}` : '') + u.hash);
}

async function bootCanvasPage() {
  const settled = await Promise.allSettled([loadModels()]);
  settled.forEach((r) => {
    if (r.status === 'rejected') toast(r.reason?.message || String(r.reason), 'err');
  });

  const params = new URLSearchParams(window.location.search);
  const canvasId = params.get('canvas');

  const runOpen = async (orch) => {
    await openWorkflowCanvas({
      request: api,
      orch,
      models: modelsCache,
      toast,
      onSaved: () => toast('已保存', 'ok')
    });
  };

  if (canvasId) {
    await runOpen({ id: canvasId });
    stripQueryParams(['canvas']);
    return;
  }

  if (params.get('new') === 'canvas') {
    await runOpen(null);
    stripQueryParams(['new']);
    return;
  }

  await runOpen(null);
}

void bootCanvasPage().then(() => {
  window.addEventListener('resize', refreshWorkflowEditorViewport);
  setTimeout(refreshWorkflowEditorViewport, 300);
});
