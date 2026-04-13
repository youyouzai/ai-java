import { v4 as uuidv4 } from 'uuid';
import { getPool } from '../db/init.js';
import { qAll, qOne, qRun } from '../db/query.js';
import { buildCreateTableSql, validateFields } from './ddl.js';
import { syncGeneratedApisForModel } from './apiRegistry.js';

function now() {
  return new Date().toISOString();
}

function slugTableName(name) {
  const s = name.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
  if (!s) throw new Error('Invalid model name for table');
  return s.toLowerCase();
}

function parseJsonField(v) {
  if (v == null) return [];
  if (typeof v === 'object') return v;
  try {
    return JSON.parse(v);
  } catch {
    return [];
  }
}

function parseRow(row) {
  return {
    id: row.id,
    name: row.name,
    displayName: row.display_name,
    description: row.description,
    fields: parseJsonField(row.fields_json),
    published: Boolean(row.published),
    tableName: row.table_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function listModels() {
  const rows = await qAll('SELECT * FROM models ORDER BY created_at DESC');
  return rows.map(parseRow);
}

export async function getModel(id) {
  const row = await qOne('SELECT * FROM models WHERE id = ?', [id]);
  return row ? parseRow(row) : null;
}

export async function getModelByName(name) {
  const row = await qOne('SELECT * FROM models WHERE name = ?', [name]);
  return row ? parseRow(row) : null;
}

export async function createModel(body) {
  validateFields(body.fields);
  const id = uuidv4();
  const name = String(body.name).trim();
  if (!name) throw new Error('name is required');
  const tableName = body.tableName ? slugTableName(body.tableName) : slugTableName(name);
  const t = now();
  await qRun(
    `INSERT INTO models (id, name, display_name, description, fields_json, published, table_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, CAST(? AS JSON), 0, ?, ?, ?)`,
    [
      id,
      name,
      body.displayName ?? name,
      body.description ?? '',
      JSON.stringify(body.fields),
      tableName,
      t,
      t
    ]
  );
  return getModel(id);
}

export async function updateModel(id, body) {
  const existing = await getModel(id);
  if (!existing) return null;
  const t = now();
  if (existing.published) {
    if (
      body.fields != null ||
      body.tableName != null ||
      (body.name != null && String(body.name).trim() !== existing.name)
    ) {
      throw new Error('已发布模型仅可修改显示名与说明');
    }
    const displayName = body.displayName ?? existing.displayName;
    const description = body.description ?? existing.description;
    await qRun(`UPDATE models SET display_name = ?, description = ?, updated_at = ? WHERE id = ?`, [
      displayName,
      description,
      t,
      id
    ]);
    return getModel(id);
  }
  if (body.fields) validateFields(body.fields);
  const fields = body.fields ?? existing.fields;
  const displayName = body.displayName ?? existing.displayName;
  const description = body.description ?? existing.description;
  const tableName = body.tableName ? slugTableName(body.tableName) : existing.tableName;
  await qRun(
    `UPDATE models SET display_name = ?, description = ?, fields_json = CAST(? AS JSON), table_name = ?, updated_at = ? WHERE id = ?`,
    [displayName, description, JSON.stringify(fields), tableName, t, id]
  );
  return getModel(id);
}

export async function deleteModel(id) {
  const existing = await getModel(id);
  if (!existing) return false;
  if (existing.published) {
    throw new Error('Unpublish or drop table not implemented; cannot delete published model');
  }
  await qRun('DELETE FROM api_definitions WHERE model_id = ?', [id]);
  await qRun('DELETE FROM models WHERE id = ?', [id]);
  return true;
}

export async function publishModel(id) {
  const m = await getModel(id);
  if (!m) throw new Error('Model not found');
  if (m.published) return m;
  validateFields(m.fields);
  const sql = buildCreateTableSql(m.tableName, m.fields);
  await getPool().query(sql);
  const t = now();
  await qRun('UPDATE models SET published = 1, updated_at = ? WHERE id = ?', [t, id]);
  await syncGeneratedApisForModel(m.id, m.name, m.tableName, m.fields);
  return getModel(id);
}

/** 已发布模型重新写入 5 条 CRUD 接口登记（与当前字段一致） */
export async function resyncGeneratedApis(id) {
  const m = await getModel(id);
  if (!m) throw new Error('Model not found');
  if (!m.published) throw new Error('模型未发布，请先发布后再同步 API');
  validateFields(m.fields);
  await syncGeneratedApisForModel(m.id, m.name, m.tableName, m.fields);
  return getModel(id);
}

export function exportModelDdl(model) {
  return buildCreateTableSql(model.tableName, model.fields);
}
