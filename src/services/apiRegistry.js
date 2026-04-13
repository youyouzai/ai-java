import { v4 as uuidv4 } from 'uuid';
import { qAll, qOne, qRun } from '../db/query.js';

function now() {
  return new Date().toISOString();
}

const BASE = '/api/data';

export async function syncGeneratedApisForModel(modelId, modelName, tableName, fields) {
  const t = now();
  const resource = encodeURIComponent(modelName);
  const specs = [
    {
      name: `${modelName} 列表`,
      path: `${BASE}/${resource}`,
      method: 'GET',
      meta: { op: 'list', tableName, fields }
    },
    {
      name: `${modelName} 详情`,
      path: `${BASE}/${resource}/:id`,
      method: 'GET',
      meta: { op: 'get', tableName, fields }
    },
    {
      name: `${modelName} 创建`,
      path: `${BASE}/${resource}`,
      method: 'POST',
      meta: { op: 'create', tableName, fields }
    },
    {
      name: `${modelName} 更新`,
      path: `${BASE}/${resource}/:id`,
      method: 'PUT',
      meta: { op: 'update', tableName, fields }
    },
    {
      name: `${modelName} 删除`,
      path: `${BASE}/${resource}/:id`,
      method: 'DELETE',
      meta: { op: 'delete', tableName, fields }
    }
  ];

  await qRun('DELETE FROM api_definitions WHERE model_id = ? AND kind = ?', [modelId, 'generated']);

  for (const s of specs) {
    await qRun(
      `INSERT INTO api_definitions (id, name, description, kind, model_id, path, method, enabled, meta_json, created_at, updated_at)
       VALUES (?, ?, ?, 'generated', ?, ?, ?, 1, CAST(? AS JSON), ?, ?)`,
      [
        uuidv4(),
        s.name,
        '',
        modelId,
        s.path,
        s.method,
        JSON.stringify(s.meta),
        t,
        t
      ]
    );
  }
}

export async function listApiDefinitions() {
  const rows = await qAll(
    `SELECT a.*, m.name AS model_name FROM api_definitions a
     LEFT JOIN models m ON m.id = a.model_id
     ORDER BY a.kind, a.path, a.method`
  );
  return rows.map(parseApiRow);
}

export async function getApiDefinition(id) {
  const row = await qOne('SELECT * FROM api_definitions WHERE id = ?', [id]);
  return row ? parseApiRow(row) : null;
}

function parseMeta(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

function parseApiRow(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    kind: row.kind,
    modelId: row.model_id,
    modelName: row.model_name ?? null,
    path: row.path,
    method: row.method,
    enabled: Boolean(row.enabled),
    meta: parseMeta(row.meta_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function createCustomApi(body) {
  const id = uuidv4();
  const t = now();
  if (!body.path || !body.method || !body.name) {
    throw new Error('name, path, method required');
  }
  await qRun(
    `INSERT INTO api_definitions (id, name, description, kind, model_id, path, method, enabled, meta_json, created_at, updated_at)
     VALUES (?, ?, ?, 'custom', ?, ?, ?, ?, CAST(? AS JSON), ?, ?)`,
    [
      id,
      body.name,
      body.description ?? '',
      body.modelId ?? null,
      body.path,
      String(body.method).toUpperCase(),
      body.enabled !== false ? 1 : 0,
      JSON.stringify(body.meta ?? {}),
      t,
      t
    ]
  );
  return getApiDefinition(id);
}

export async function updateCustomApi(id, body) {
  const existing = await getApiDefinition(id);
  if (!existing || existing.kind !== 'custom') {
    return null;
  }
  const t = now();
  await qRun(
    `UPDATE api_definitions SET name = ?, description = ?, path = ?, method = ?, enabled = ?, meta_json = CAST(? AS JSON), updated_at = ?
     WHERE id = ? AND kind = 'custom'`,
    [
      body.name ?? existing.name,
      body.description ?? existing.description,
      body.path ?? existing.path,
      String(body.method ?? existing.method).toUpperCase(),
      body.enabled !== false ? 1 : 0,
      JSON.stringify(body.meta ?? existing.meta ?? {}),
      t,
      id
    ]
  );
  return getApiDefinition(id);
}

export async function deleteCustomApi(id) {
  const existing = await getApiDefinition(id);
  if (!existing || existing.kind !== 'custom') return false;
  await qRun("DELETE FROM api_definitions WHERE id = ? AND kind = 'custom'", [id]);
  return true;
}

/** 模型生成的接口：仅可改展示名、说明、是否启用（路径/方法由平台路由固定） */
export async function updateGeneratedApi(id, body) {
  const existing = await getApiDefinition(id);
  if (!existing || existing.kind !== 'generated') return null;
  const t = now();
  const enabled =
    body.enabled !== undefined ? (body.enabled ? 1 : 0) : existing.enabled ? 1 : 0;
  await qRun(
    `UPDATE api_definitions SET name = ?, description = ?, enabled = ?, updated_at = ?
     WHERE id = ? AND kind = 'generated'`,
    [body.name ?? existing.name, body.description ?? existing.description, enabled, t, id]
  );
  return getApiDefinition(id);
}

export async function deleteGeneratedApi(id) {
  const existing = await getApiDefinition(id);
  if (!existing || existing.kind !== 'generated') return false;
  await qRun("DELETE FROM api_definitions WHERE id = ? AND kind = 'generated'", [id]);
  return true;
}

/** 编排与 API 管理统一：使用编排 id 作为 api_definitions 主键 */
export async function upsertOrchestrationApi(orch) {
  const t = now();
  const existing = await qOne(
    "SELECT created_at FROM api_definitions WHERE id = ? AND kind = 'orchestration'",
    [orch.id]
  );
  const createdAt = existing?.created_at ?? orch.createdAt ?? t;
  await qRun("DELETE FROM api_definitions WHERE id = ? AND kind = 'orchestration'", [orch.id]);
  await qRun(
    `INSERT INTO api_definitions (id, name, description, kind, model_id, path, method, enabled, meta_json, created_at, updated_at)
     VALUES (?, ?, ?, 'orchestration', NULL, ?, ?, 1, CAST(? AS JSON), ?, ?)`,
    [
      orch.id,
      orch.name,
      orch.description ?? '',
      orch.outputPath,
      String(orch.method || 'POST').toUpperCase(),
      JSON.stringify({
        orchestrationId: orch.id,
        steps: orch.steps,
        workflowMode: Boolean(orch.workflow)
      }),
      createdAt,
      t
    ]
  );
}

export async function deleteOrchestrationApi(id) {
  await qRun("DELETE FROM api_definitions WHERE id = ? AND kind = 'orchestration'", [id]);
}

export async function listEnabledGeneratedAndCustom() {
  const all = await listApiDefinitions();
  return all.filter((a) => a.enabled && (a.kind === 'generated' || a.kind === 'custom'));
}
