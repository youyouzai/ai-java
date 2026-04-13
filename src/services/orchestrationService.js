import { v4 as uuidv4 } from 'uuid';
import { qAll, qOne, qRun } from '../db/query.js';
import { getModelByName } from './modelService.js';
import * as crud from './crudService.js';
import { resolveValue } from './templateResolver.js';
import { upsertOrchestrationApi, deleteOrchestrationApi } from './apiRegistry.js';
import { runWorkflow } from './workflowRunner.js';
import { getDrawflowHomeData } from './drawflowGraph.js';

function now() {
  return new Date().toISOString();
}

function parseJsonCol(v, fallback) {
  if (v == null) return fallback;
  if (typeof v === 'object') return v;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
}

function parseWorkflowRow(row) {
  if (!row.workflow_json) return null;
  return parseJsonCol(row.workflow_json, null);
}

function normalizeWorkflowInput(wf) {
  if (wf == null || wf === '') return null;
  if (typeof wf === 'string') {
    try {
      return JSON.parse(wf);
    } catch {
      return null;
    }
  }
  return wf;
}

function hasRunnableWorkflow(wf) {
  const w = normalizeWorkflowInput(wf);
  const home = getDrawflowHomeData(w);
  return !!(home && Object.keys(home).length > 0);
}

function mapOrchestrationRow(row) {
  const workflow = parseWorkflowRow(row);
  const steps = parseJsonCol(row.steps_json, []);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    steps: Array.isArray(steps) ? steps : [],
    workflowMode: Boolean(workflow),
    outputPath: row.output_path,
    method: row.method,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    workflow
  };
}

export async function listOrchestrations() {
  const rows = await qAll('SELECT * FROM orchestrations ORDER BY created_at DESC');
  return rows.map((row) => {
    const o = mapOrchestrationRow(row);
    const { workflow, ...rest } = o;
    return rest;
  });
}

export async function getOrchestration(id) {
  const row = await qOne('SELECT * FROM orchestrations WHERE id = ?', [id]);
  if (!row) return null;
  return mapOrchestrationRow(row);
}

export async function createOrchestration(body) {
  if (!body.name || !body.outputPath) {
    throw new Error('name, outputPath 必填');
  }
  const wf = normalizeWorkflowInput(body.workflow);
  const steps = Array.isArray(body.steps) ? body.steps : [];
  const wfOk = hasRunnableWorkflow(wf);
  if (!wfOk && (!steps.length || !Array.isArray(steps))) {
    throw new Error(
      '请提供有效的画布数据（至少一个节点）或 JSON steps。若刚保存画布仍失败，请确认页面已展开画布区域后再编辑。'
    );
  }
  const id = uuidv4();
  const t = now();
  await qRun(
    `INSERT INTO orchestrations (id, name, description, steps_json, workflow_json, output_path, method, created_at, updated_at)
     VALUES (?, ?, ?, CAST(? AS JSON), ?, ?, ?, ?, ?)`,
    [
      id,
      body.name,
      body.description ?? '',
      JSON.stringify(steps),
      wf ? JSON.stringify(wf) : null,
      body.outputPath,
      String(body.method || 'POST').toUpperCase(),
      t,
      t
    ]
  );
  const created = await getOrchestration(id);
  await upsertOrchestrationApi(created);
  return created;
}

export async function updateOrchestration(id, body) {
  const existing = await getOrchestration(id);
  if (!existing) return null;
  const t = now();
  let workflowJson;
  if (body.workflow !== undefined) {
    const w = normalizeWorkflowInput(body.workflow);
    workflowJson = w ? JSON.stringify(w) : null;
  } else {
    workflowJson = existing.workflow ? JSON.stringify(existing.workflow) : null;
  }
  const steps = body.steps !== undefined ? body.steps : existing.steps;
  await qRun(
    `UPDATE orchestrations SET name = ?, description = ?, steps_json = CAST(? AS JSON), workflow_json = ?, output_path = ?, method = ?, updated_at = ?
     WHERE id = ?`,
    [
      body.name ?? existing.name,
      body.description ?? existing.description,
      JSON.stringify(Array.isArray(steps) ? steps : []),
      workflowJson,
      body.outputPath ?? existing.outputPath,
      String(body.method ?? existing.method).toUpperCase(),
      t,
      id
    ]
  );
  const updated = await getOrchestration(id);
  if (updated) await upsertOrchestrationApi(updated);
  return updated;
}

export async function deleteOrchestration(id) {
  await deleteOrchestrationApi(id);
  const result = await qRun('DELETE FROM orchestrations WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

/**
 * Step shape: { modelName, op: 'list'|'get'|'create'|'update'|'delete', id?, body?, limit?, offset? }
 * Templates in id/body use {{steps.0.data}} style paths on ctx { steps, body }
 */
export async function runOrchestration(steps, reqBody = {}) {
  const ctx = { body: reqBody, steps: [] };
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const model = await getModelByName(step.modelName);
    if (!model || !model.published) {
      throw new Error(`Model not found or not published: ${step.modelName}`);
    }
    const op = step.op;
    const resolvedId = step.id != null ? resolveValue(step.id, ctx) : undefined;
    const resolvedBody = step.body != null ? resolveValue(step.body, ctx) : undefined;
    let result;
    if (op === 'list') {
      result = await crud.listRows(model.tableName, model.fields, {
        limit: step.limit,
        offset: step.offset
      });
    } else if (op === 'get') {
      if (!resolvedId) throw new Error('get requires id');
      result = await crud.getRow(model.tableName, model.fields, resolvedId);
    } else if (op === 'create') {
      result = await crud.createRow(model.tableName, model.fields, resolvedBody ?? {});
    } else if (op === 'update') {
      if (!resolvedId) throw new Error('update requires id');
      result = await crud.updateRow(model.tableName, model.fields, resolvedId, resolvedBody ?? {});
    } else if (op === 'delete') {
      if (!resolvedId) throw new Error('delete requires id');
      result = { deleted: await crud.deleteRow(model.tableName, resolvedId) };
    } else {
      throw new Error(`Unknown op: ${op}`);
    }
    ctx.steps.push({ index: i, op, modelName: step.modelName, data: result });
  }
  return ctx;
}

/**
 * 统一执行：优先可视化工作流，否则走线性 steps
 */
export async function executeOrchestration(orch, reqBody = {}) {
  if (orch.workflow && hasRunnableWorkflow(orch.workflow)) {
    return runWorkflow(orch.workflow, reqBody);
  }
  const ctx = await runOrchestration(orch.steps || [], reqBody);
  return {
    body: reqBody,
    steps: ctx.steps,
    result: ctx.steps.length ? ctx.steps[ctx.steps.length - 1].data : null,
    logs: []
  };
}
