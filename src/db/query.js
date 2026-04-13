import { getPool } from './init.js';

/**
 * 无占位符时用 query()：部分 MySQL/MariaDB 下对「无参 prepared statement」
 * 会报 Incorrect arguments to mysqld_stmt_execute。
 */
function runRead(sql, params) {
  const pool = getPool();
  if (!params.length) {
    return pool.query(sql);
  }
  return pool.execute(sql, params);
}

export async function qAll(sql, params = []) {
  const p = params ?? [];
  const [rows] = await runRead(sql, p);
  return rows;
}

export async function qOne(sql, params = []) {
  const rows = await qAll(sql, params ?? []);
  return rows[0] ?? null;
}

/** INSERT/UPDATE/DELETE → ResultSetHeader */
export async function qRun(sql, params = []) {
  const pool = getPool();
  const p = params ?? [];
  if (!p.length) {
    const [result] = await pool.query(sql);
    return result;
  }
  const [result] = await pool.execute(sql, p);
  return result;
}
