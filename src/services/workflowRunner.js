import vm from 'node:vm';
import { drawflowToGraph, topologicalSort } from './drawflowGraph.js';
import { getModelByName } from './modelService.js';
import * as crud from './crudService.js';
import { resolveValue } from './templateResolver.js';
import { runOrchestrationSql } from './workflowSql.js';

function buildTemplateCtx(ctx, input) {
  return {
    body: ctx.body,
    steps: ctx.trace,
    nodeOutputs: ctx.nodeOutputs,
    /** 兼容简写 {{nodes.12.x}} */
    nodes: ctx.nodeOutputs,
    input
  };
}

function computeNodeInput(nodeId, edges, ctx) {
  const parents = edges.filter((e) => e.to === nodeId).map((e) => e.from);
  if (parents.length === 0) {
    return { body: ctx.body };
  }
  if (parents.length === 1) {
    return ctx.nodeOutputs[parents[0]];
  }
  const o = {};
  for (const p of parents) {
    o[p] = ctx.nodeOutputs[p];
  }
  return o;
}

function runUserCode(source, input, ctx) {
  const logs = [];
  const safeConsole = {
    log: (...args) => {
      logs.push(
        args
          .map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a)))
          .join(' ')
      );
    },
    warn: (...args) => safeConsole.log('[warn]', ...args),
    error: (...args) => safeConsole.log('[error]', ...args)
  };

  const sandbox = vm.createContext({
    input,
    ctx: {
      body: ctx.body,
      nodeOutputs: { ...ctx.nodeOutputs },
      steps: ctx.trace
    },
    console: safeConsole,
    JSON,
    Math,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    BigInt,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent
  });

  const code = `
    (function (input, ctx) {
      ${source}
    })(input, ctx);
  `;

  let result;
  try {
    result = vm.runInContext(code, sandbox, {
      filename: 'workflow-node.js',
      timeout: 8000
    });
  } catch (e) {
    throw new Error(`代码节点执行失败: ${e.message}`);
  }

  return { result, logs };
}

async function executeNode(node, input, ctx) {
  const t = node.type;
  const data = node.data || {};
  const tcx = buildTemplateCtx(ctx, input);

  if (t === 'start') {
    return input;
  }

  if (t === 'model') {
    const modelName = String(data.modelName || '').trim();
    if (!modelName) throw new Error('模型节点缺少 modelName');
    const model = await getModelByName(modelName);
    if (!model?.published) throw new Error(`模型未发布或不存在: ${modelName}`);
    const op = String(data.op || 'list');
    const resolvedId = data.id != null ? resolveValue(data.id, tcx) : undefined;
    const resolvedBody = data.body != null ? resolveValue(data.body, tcx) : undefined;
    if (op === 'list') {
      return await crud.listRows(model.tableName, model.fields, {
        limit: data.limit != null ? Number(data.limit) : undefined,
        offset: data.offset != null ? Number(data.offset) : undefined
      });
    }
    if (op === 'get') {
      if (!resolvedId) throw new Error('get 需要 id');
      return await crud.getRow(model.tableName, model.fields, resolvedId);
    }
    if (op === 'create') {
      return await crud.createRow(model.tableName, model.fields, resolvedBody ?? {});
    }
    if (op === 'update') {
      if (!resolvedId) throw new Error('update 需要 id');
      return await crud.updateRow(model.tableName, model.fields, resolvedId, resolvedBody ?? {});
    }
    if (op === 'delete') {
      if (!resolvedId) throw new Error('delete 需要 id');
      return { deleted: await crud.deleteRow(model.tableName, resolvedId) };
    }
    throw new Error(`未知模型操作: ${op}`);
  }

  if (t === 'http') {
    const url = String(resolveValue(data.url || '', tcx)).trim();
    if (!url) throw new Error('HTTP 节点缺少 url');
    const method = String(data.method || 'GET').toUpperCase();
    let headers = {};
    if (data.headers) {
      const h = typeof data.headers === 'string' ? data.headers : JSON.stringify(data.headers);
      try {
        headers = JSON.parse(resolveValue(h, tcx));
      } catch {
        headers = {};
      }
    }
    let body = undefined;
    if (method !== 'GET' && method !== 'HEAD' && data.body != null) {
      const b = resolveValue(data.body, tcx);
      body = typeof b === 'string' ? b : JSON.stringify(b);
    }
    const res = await fetch(url, { method, headers, body });
    const text = await res.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
    return { status: res.status, headers: Object.fromEntries(res.headers.entries()), data: parsed };
  }

  if (t === 'code') {
    const source = String(data.code ?? '');
    if (!source.trim()) throw new Error('代码节点为空');
    const { result, logs } = runUserCode(source, input, ctx);
    ctx.logs.push(...logs);
    return result;
  }

  if (t === 'transform') {
    const template = data.template;
    if (template == null) return input;
    return resolveValue(template, { ...tcx, input });
  }

  if (t === 'sql') {
    const sqlTpl = data.sql != null ? String(data.sql) : '';
    if (!sqlTpl.trim()) throw new Error('SQL 节点缺少 sql');
    const resolved = String(resolveValue(sqlTpl, tcx)).trim();
    return await runOrchestrationSql(resolved);
  }

  throw new Error(`未知节点类型: ${t}`);
}

/**
 * @param {object} wrapper — { drawflow: editor.export() } 或 export 根对象
 * @param {object} reqBody — HTTP 请求体（与 query 合并后传入）
 */
export async function runWorkflow(wrapper, reqBody = {}) {
  const { nodes, edges } = drawflowToGraph(wrapper);
  if (!nodes.length) {
    throw new Error('工作流没有节点');
  }
  const order = topologicalSort(
    nodes.map((n) => n.id),
    edges
  );

  const ctx = {
    body: reqBody,
    nodeOutputs: {},
    trace: [],
    logs: []
  };

  const byId = new Map(nodes.map((n) => [n.id, n]));

  for (const nodeId of order) {
    const node = byId.get(nodeId);
    const input = computeNodeInput(nodeId, edges, ctx);
    const data = await executeNode(node, input, ctx);
    ctx.nodeOutputs[nodeId] = data;
    ctx.trace.push({
      nodeId,
      type: node.type,
      name: node.type,
      data
    });
  }

  const lastId = order[order.length - 1];
  const result = ctx.nodeOutputs[lastId];

  return {
    body: reqBody,
    steps: ctx.trace,
    result,
    logs: ctx.logs
  };
}
