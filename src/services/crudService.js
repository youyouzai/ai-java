import { v4 as uuidv4 } from 'uuid';
import { qAll, qOne, qRun } from '../db/query.js';

function qIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(name))) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return '`' + String(name).replace(/`/g, '``') + '`';
}

function now() {
  return new Date().toISOString();
}

function rowToObject(row, fieldNames) {
  if (!row) return null;
  const o = { ...row };
  for (const k of Object.keys(o)) {
    if (o[k] === null) continue;
    const f = fieldNames.find((x) => x.name === k);
    if (f && (f.type === 'boolean' || f.type === 'bool')) {
      o[k] = Boolean(o[k]);
    }
    if (f && f.type === 'json') {
      if (typeof o[k] === 'object' && o[k] !== null) continue;
      try {
        o[k] = JSON.parse(o[k]);
      } catch {
        /* keep string */
      }
    }
  }
  return o;
}

function normalizeIncoming(body, fields, isCreate) {
  const out = {};
  for (const f of fields) {
    if (body[f.name] === undefined) continue;
    let v = body[f.name];
    const t = (f.type || 'string').toLowerCase();
    if (t === 'boolean' || t === 'bool') {
      v = v ? 1 : 0;
    } else if (t === 'json' && v !== null && typeof v === 'object') {
      v = JSON.stringify(v);
    }
    out[f.name] = v;
  }
  if (isCreate) {
    for (const f of fields) {
      if (f.required && out[f.name] === undefined && f.default === undefined) {
        throw new Error(`Missing required field: ${f.name}`);
      }
      if (out[f.name] === undefined && f.default !== undefined) {
        const ft = (f.type || 'string').toLowerCase();
        let v = f.default;
        if (ft === 'boolean' || ft === 'bool') v = f.default ? 1 : 0;
        if (ft === 'json' && typeof f.default === 'object') v = JSON.stringify(f.default);
        out[f.name] = v;
      }
    }
  }
  return out;
}

export async function listRows(tableName, fields, { limit = 100, offset = 0 } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const off = Math.max(Number(offset) || 0, 0);
  const limInt = Number.isFinite(lim) ? Math.floor(lim) : 100;
  const offInt = Number.isFinite(off) ? Math.floor(off) : 0;
  // MySQL 对 LIMIT/OFFSET 使用占位符时，部分版本/驱动会报 Incorrect arguments to mysqld_stmt_execute
  const rows = await qAll(
    `SELECT * FROM ${qIdent(tableName)} ORDER BY ${qIdent('updated_at')} DESC LIMIT ${limInt} OFFSET ${offInt}`,
    []
  );
  return rows.map((r) => rowToObject(r, fields));
}

export async function countRows(tableName) {
  const row = await qOne(`SELECT COUNT(*) AS c FROM ${qIdent(tableName)}`);
  return Number(row?.c ?? 0);
}

export async function getRow(tableName, fields, id) {
  const row = await qOne(`SELECT * FROM ${qIdent(tableName)} WHERE ${qIdent('id')} = ?`, [id]);
  return rowToObject(row, fields);
}

export async function createRow(tableName, fields, body) {
  const data = normalizeIncoming(body, fields, true);
  const id = body.id && String(body.id).trim() ? String(body.id).trim() : uuidv4();
  const t = now();
  const cols = ['id', ...Object.keys(data), 'created_at', 'updated_at'];
  const placeholders = cols.map(() => '?').join(', ');
  const values = [id, ...Object.values(data), t, t];
  await qRun(
    `INSERT INTO ${qIdent(tableName)} (${cols.map(qIdent).join(', ')}) VALUES (${placeholders})`,
    values
  );
  return getRow(tableName, fields, id);
}

export async function updateRow(tableName, fields, id, body) {
  const existing = await getRow(tableName, fields, id);
  if (!existing) return null;
  const data = normalizeIncoming(body, fields, false);
  if (Object.keys(data).length === 0) return existing;
  const t = now();
  const sets = Object.keys(data)
    .map((k) => `${qIdent(k)} = ?`)
    .concat([`${qIdent('updated_at')} = ?`])
    .join(', ');
  const values = [...Object.values(data), t, id];
  await qRun(`UPDATE ${qIdent(tableName)} SET ${sets} WHERE ${qIdent('id')} = ?`, values);
  return getRow(tableName, fields, id);
}

export async function deleteRow(tableName, id) {
  const result = await qRun(`DELETE FROM ${qIdent(tableName)} WHERE ${qIdent('id')} = ?`, [id]);
  return result.affectedRows > 0;
}
