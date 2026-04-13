function extractHomeData(obj) {
  if (!obj || typeof obj !== 'object') return null;
  return obj.drawflow?.Home?.data ?? obj.Home?.data ?? null;
}

/** 从保存的 workflow 对象中取出 Drawflow 的模块 data（兼容多包一层、任意模块名、JSON 字符串） */
export function getDrawflowHomeData(wrapper) {
  if (wrapper == null) return null;
  if (typeof wrapper === 'string') {
    try {
      wrapper = JSON.parse(wrapper);
    } catch {
      return null;
    }
  }
  if (typeof wrapper !== 'object') return null;
  let home = extractHomeData(wrapper);
  if (!home && wrapper.drawflow) {
    home = extractHomeData(wrapper.drawflow);
  }
  if (!home && wrapper.drawflow && typeof wrapper.drawflow === 'object') {
    for (const mod of Object.values(wrapper.drawflow)) {
      if (mod && typeof mod === 'object' && mod.data != null && typeof mod.data === 'object') {
        home = mod.data;
        break;
      }
    }
  }
  return home;
}

/**
 * 将 Drawflow export 转为有向图 { nodes, edges }
 * 支持：① editor.export() 根对象 ② { drawflow: editor.export() } 包一层
 */
export function drawflowToGraph(wrapper) {
  const home = getDrawflowHomeData(wrapper);
  if (!home || typeof home !== 'object') {
    throw new Error('无效的 workflow 数据（需要 Drawflow 的 Home.data）');
  }
  const nodes = [];
  const edges = [];
  for (const [idStr, node] of Object.entries(home)) {
    const id = String(idStr);
    let data = node.data;
    if (data == null) data = {};
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        data = {};
      }
    }
    const type = node.name || 'unknown';
    nodes.push({ id, type, data });
    const outs = node.outputs || {};
    for (const outPort of Object.values(outs)) {
      const conns = outPort?.connections || [];
      for (const c of conns) {
        if (c?.node != null) {
          edges.push({ from: id, to: String(c.node) });
        }
      }
    }
  }
  return { nodes, edges };
}

export function topologicalSort(nodeIds, edges) {
  const ids = new Set(nodeIds);
  const adj = new Map();
  const indeg = new Map();
  for (const id of ids) {
    adj.set(id, []);
    indeg.set(id, 0);
  }
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    adj.get(e.from).push(e.to);
    indeg.set(e.to, indeg.get(e.to) + 1);
  }
  const q = [...ids].filter((id) => indeg.get(id) === 0);
  const order = [];
  while (q.length) {
    const u = q.shift();
    order.push(u);
    for (const v of adj.get(u)) {
      indeg.set(v, indeg.get(v) - 1);
      if (indeg.get(v) === 0) q.push(v);
    }
  }
  if (order.length !== ids.size) {
    throw new Error('工作流存在环路，无法执行');
  }
  return order;
}
