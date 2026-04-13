import { qAll, qRun } from '../db/query.js';

/**
 * 编排内 SQL：模板展开后校验，再执行。
 * 禁止多语句与 DDL/权限类语句；允许 SELECT / DML（INSERT/UPDATE/DELETE/REPLACE）及 WITH…SELECT。
 */
export function assertSafeOrchestrationSql(raw) {
  let s = String(raw ?? '').trim();
  if (!s) throw new Error('SQL 为空');
  s = s.replace(/;+\s*$/g, '');
  if (/;/.test(s)) throw new Error('仅允许单条 SQL，不能包含分号');
  const trimmed = s.trim();
  const dangerous =
    /^\s*(DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|CALL|EXECUTE|PREPARE|LOCK\s+TABLES|UNLOCK\s+TABLES|USE|DELIMITER)\b/i;
  if (dangerous.test(trimmed)) {
    throw new Error('不允许使用该类型的 SQL 语句');
  }
  const allowed = /^\s*(SELECT|INSERT|UPDATE|DELETE|REPLACE|WITH)\b/i;
  if (!allowed.test(trimmed)) {
    throw new Error('仅允许以 SELECT、WITH、INSERT、UPDATE、DELETE、REPLACE 开头的语句');
  }
  return s;
}

export async function runOrchestrationSql(resolvedSql) {
  const sql = assertSafeOrchestrationSql(resolvedSql);
  const isRead = /^\s*(WITH|SELECT)/i.test(sql);
  if (isRead) {
    const rows = await qAll(sql, []);
    return { rows, rowCount: rows.length };
  }
  const result = await qRun(sql, []);
  return {
    affectedRows: result.affectedRows ?? 0,
    insertId: result.insertId,
    warningStatus: result.warningStatus
  };
}
