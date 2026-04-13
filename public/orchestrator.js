import {
  mountOrchestrationList,
  setOrchestrationListToast,
  loadOrchestrationList
} from './orch-list-core.js';

function orchToast(msg, kind = 'ok') {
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

setOrchestrationListToast(orchToast);
mountOrchestrationList();
loadOrchestrationList().catch((e) => orchToast(e.message, 'err'));
