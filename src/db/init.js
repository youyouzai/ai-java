import mysql from 'mysql2/promise';

let pool;

function config() {
  const database = process.env.MYSQL_DATABASE || 'model_api_platform';
  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error('MYSQL_DATABASE must contain only letters, digits, and underscore');
  }
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD ?? 'root',
    database
  };
}

export async function initDb() {
  const { host, port, user, password, database } = config();

  const admin = await mysql.createConnection({ host, port, user, password });
  await admin.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await admin.end();

  pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 10,
    enableKeepAlive: true
  });

  await migrate(pool);
  console.log(`MySQL: ${user}@${host}:${port}/${database}`);
  return pool;
}

export function getPool() {
  if (!pool) {
    throw new Error('Database not initialized. Call await initDb() before starting the server.');
  }
  return pool;
}

async function migrate(p) {
  await p.query(`
    CREATE TABLE IF NOT EXISTS models (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      display_name VARCHAR(255) NULL,
      description TEXT NULL,
      fields_json JSON NOT NULL,
      published TINYINT(1) NOT NULL DEFAULT 0,
      table_name VARCHAR(255) NOT NULL,
      created_at VARCHAR(32) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      UNIQUE KEY uk_models_name (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS api_definitions (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      name VARCHAR(512) NOT NULL,
      description TEXT NULL,
      kind VARCHAR(32) NOT NULL,
      model_id VARCHAR(36) NULL,
      path VARCHAR(1024) NOT NULL,
      method VARCHAR(16) NOT NULL,
      enabled TINYINT(1) NOT NULL DEFAULT 1,
      meta_json JSON NULL,
      created_at VARCHAR(32) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      KEY idx_api_model (model_id),
      CONSTRAINT fk_api_definitions_model FOREIGN KEY (model_id) REFERENCES models(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS orchestrations (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      name VARCHAR(512) NOT NULL,
      description TEXT NULL,
      steps_json JSON NOT NULL,
      workflow_json LONGTEXT NULL,
      output_path VARCHAR(1024) NOT NULL,
      method VARCHAR(16) NOT NULL DEFAULT 'POST',
      created_at VARCHAR(32) NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const [cols] = await p.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orchestrations' AND COLUMN_NAME = 'workflow_json'`
  );
  if (!cols.length) {
    await p.query('ALTER TABLE orchestrations ADD COLUMN workflow_json LONGTEXT NULL');
  }
}
