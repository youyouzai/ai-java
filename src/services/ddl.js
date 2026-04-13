/** MySQL 列类型（发布模型时建表） */
const TYPE_MAP = {
  string: 'VARCHAR(512)',
  text: 'TEXT',
  integer: 'INT',
  int: 'INT',
  number: 'DOUBLE',
  float: 'DOUBLE',
  boolean: 'TINYINT(1)',
  bool: 'TINYINT(1)',
  datetime: 'VARCHAR(32)',
  date: 'VARCHAR(32)',
  json: 'JSON'
};

function sqlIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return '`' + name.replace(/`/g, '``') + '`';
}

export function buildCreateTableSql(tableName, fields) {
  const cols = [];
  cols.push(`${sqlIdent('id')} VARCHAR(36) NOT NULL PRIMARY KEY`);
  for (const f of fields) {
    const colName = f.name;
    const t = (f.type || 'string').toLowerCase();
    const sqlType = TYPE_MAP[t] || 'VARCHAR(512)';
    let def = `${sqlIdent(colName)} ${sqlType}`;
    if (f.required && f.default == null) {
      def += ' NOT NULL';
    }
    if (f.unique) {
      def += ' UNIQUE';
    }
    if (f.default !== undefined && f.default !== null) {
      const v =
        typeof f.default === 'string'
          ? `'${String(f.default).replace(/'/g, "''")}'`
          : f.default === true
            ? '1'
            : f.default === false
              ? '0'
              : Number(f.default);
      def += ` DEFAULT ${v}`;
    }
    cols.push(def);
  }
  cols.push(`${sqlIdent('created_at')} VARCHAR(32) NOT NULL`);
  cols.push(`${sqlIdent('updated_at')} VARCHAR(32) NOT NULL`);
  return `CREATE TABLE IF NOT EXISTS ${sqlIdent(tableName)} (\n  ${cols.join(',\n  ')}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
}

export function validateFields(fields) {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error('fields must be a non-empty array');
  }
  const names = new Set(['id', 'created_at', 'updated_at']);
  for (const f of fields) {
    if (!f.name || typeof f.name !== 'string') {
      throw new Error('Each field needs a name');
    }
    if (names.has(f.name)) {
      throw new Error(`Reserved field name: ${f.name}`);
    }
    names.add(f.name);
  }
}
