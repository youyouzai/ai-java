import express from 'express';
import * as exportService from '../services/exportService.js';

export const exportRouter = express.Router();

const baseUrlFromReq = (req) => `${req.protocol}://${req.get('host')}`;

function safeFilename(name, ext) {
  const base = String(name || 'model').replace(/[^a-zA-Z0-9_.-]/g, '_');
  return `${base}${ext}`;
}

exportRouter.get('/models/:id/model.json', async (req, res) => {
  try {
    const data = await exportService.exportSingleModelDefinition(req.params.id);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(data.name, '-model.json')}"`);
    res.json(data);
  } catch (e) {
    const msg = e.message || '';
    res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
  }
});

exportRouter.get('/models/:id/schema.sql', async (req, res) => {
  try {
    const text = await exportService.exportSingleModelSql(req.params.id);
    const data = await exportService.exportSingleModelDefinition(req.params.id);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(data.name, '-schema.sql')}"`);
    res.send(text);
  } catch (e) {
    const msg = e.message || '';
    res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
  }
});

exportRouter.get('/models/:id/openapi.json', async (req, res) => {
  try {
    const data = await exportService.exportSingleModelDefinition(req.params.id);
    const doc = await exportService.buildOpenApiForSingleModel(baseUrlFromReq(req), req.params.id);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(data.name, '-openapi.json')}"`);
    res.json(doc);
  } catch (e) {
    const msg = e.message || '';
    res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
  }
});

exportRouter.get('/sql', async (req, res) => {
  try {
    const sql = await exportService.exportAllSql();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="schema.sql"');
    res.send(sql);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

exportRouter.get('/openapi.json', async (req, res) => {
  try {
    const doc = await exportService.buildOpenApiDocument(baseUrlFromReq(req));
    res.json(doc);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

exportRouter.get('/models.json', async (req, res) => {
  try {
    res.json(await exportService.exportModelsJson());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

exportRouter.get('/apis.json', async (req, res) => {
  try {
    res.json(await exportService.exportApisJson());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

exportRouter.get('/full.json', async (req, res) => {
  try {
    res.json({
      exportedAt: new Date().toISOString(),
      models: await exportService.exportModelsJson(),
      apis: await exportService.exportApisJson(),
      openApi: await exportService.buildOpenApiDocument(baseUrlFromReq(req)),
      sql: await exportService.exportAllSql()
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
