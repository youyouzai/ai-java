import express from 'express';
import { getModelByName } from '../services/modelService.js';
import * as crud from '../services/crudService.js';

export const dataRouter = express.Router();

function publishedOr404(model, res) {
  if (!model || !model.published) {
    res.status(404).json({ error: '模型不存在或未发布' });
    return false;
  }
  return true;
}

dataRouter.get('/:modelName', async (req, res) => {
  try {
    const m = await getModelByName(decodeURIComponent(req.params.modelName));
    if (!publishedOr404(m, res)) return;
    const rows = await crud.listRows(m.tableName, m.fields, {
      limit: req.query.limit,
      offset: req.query.offset
    });
    const includeTotal =
      req.query.includeTotal === '1' ||
      req.query.includeTotal === 'true' ||
      req.query.includeTotal === 'yes';
    if (includeTotal) {
      const total = await crud.countRows(m.tableName);
      const lim = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
      const off = Math.max(Number(req.query.offset) || 0, 0);
      res.json({ items: rows, total, limit: lim, offset: off });
      return;
    }
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

dataRouter.get('/:modelName/:id', async (req, res) => {
  try {
    const m = await getModelByName(decodeURIComponent(req.params.modelName));
    if (!publishedOr404(m, res)) return;
    const row = await crud.getRow(m.tableName, m.fields, req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.json(row);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

dataRouter.post('/:modelName', async (req, res) => {
  try {
    const m = await getModelByName(decodeURIComponent(req.params.modelName));
    if (!publishedOr404(m, res)) return;
    const row = await crud.createRow(m.tableName, m.fields, req.body || {});
    res.status(201).json(row);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

dataRouter.put('/:modelName/:id', async (req, res) => {
  try {
    const m = await getModelByName(decodeURIComponent(req.params.modelName));
    if (!publishedOr404(m, res)) return;
    const row = await crud.updateRow(m.tableName, m.fields, req.params.id, req.body || {});
    if (!row) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.json(row);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

dataRouter.delete('/:modelName/:id', async (req, res) => {
  try {
    const m = await getModelByName(decodeURIComponent(req.params.modelName));
    if (!publishedOr404(m, res)) return;
    const ok = await crud.deleteRow(m.tableName, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(204).send();
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
