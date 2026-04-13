import http from 'http';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDb } from './db/init.js';
import { modelsRouter } from './routes/models.js';
import { apisRouter } from './routes/apis.js';
import { orchestrationsRouter } from './routes/orchestrations.js';
import { exportRouter } from './routes/export.js';
import { dataRouter } from './routes/dataRouter.js';
import { orchestrationMiddleware } from './orchestrationMiddleware.js';
import { listOrchestrations, getOrchestration } from './services/orchestrationService.js';
import { upsertOrchestrationApi } from './services/apiRegistry.js';

await initDb();

for (const o of await listOrchestrations()) {
  const full = await getOrchestration(o.id);
  if (full) await upsertOrchestrationApi(full);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

const app = express();
/** 未设置 PORT 时同时监听 9020、9021；设置 PORT 时只监听该端口 */
const LISTEN_PORTS = process.env.PORT
  ? [Number(process.env.PORT)]
  : [9020, 9021];

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/models', modelsRouter);
app.use('/api/apis', apisRouter);
app.use('/api/orchestrations', orchestrationsRouter);
app.use('/api/export', exportRouter);
app.use('/api/data', dataRouter);

app.use(express.static(publicDir, { index: ['index.html'] }));

app.use(orchestrationMiddleware);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal error' });
});

for (const p of LISTEN_PORTS) {
  http.createServer(app).listen(p, () => {
    console.log(`Model API Platform listening on http://localhost:${p}`);
    console.log(
      `  管理界面: http://localhost:${p}/  编排列表: http://localhost:${p}/orchestrator.html  画布: http://localhost:${p}/orchestrator-canvas.html`
    );
    console.log(`  管理 API: /api/models  发布建表: POST /api/models/:id/publish`);
    console.log(`  数据 API: /api/data/:modelName  导出: /api/export/openapi.json /api/export/sql`);
  });
}
