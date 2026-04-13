import express from 'express';
import * as modelService from '../services/modelService.js';

export const modelsRouter = express.Router();

modelsRouter.get('/', async (req, res) => {
  try {
    res.json(await modelService.listModels());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

modelsRouter.post('/', async (req, res) => {
  try {
    const m = await modelService.createModel(req.body);
    res.status(201).json(m);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/** 具体路径须先于 `/:id`，避免被误匹配 */
modelsRouter.post('/:id/publish', async (req, res) => {
  try {
    const m = await modelService.publishModel(req.params.id);
    res.json(m);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

modelsRouter.post('/:id/sync-generated-apis', async (req, res) => {
  try {
    const m = await modelService.resyncGeneratedApis(req.params.id);
    res.json(m);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

modelsRouter.get('/:id', async (req, res) => {
  const m = await modelService.getModel(req.params.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  res.json(m);
});

modelsRouter.put('/:id', async (req, res) => {
  try {
    const m = await modelService.updateModel(req.params.id, req.body);
    if (!m) return res.status(404).json({ error: 'Not found' });
    res.json(m);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

modelsRouter.delete('/:id', async (req, res) => {
  try {
    const ok = await modelService.deleteModel(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
