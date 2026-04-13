import express from 'express';
import * as apiRegistry from '../services/apiRegistry.js';
import * as orchService from '../services/orchestrationService.js';

export const apisRouter = express.Router();

apisRouter.get('/', async (req, res) => {
  try {
    res.json(await apiRegistry.listApiDefinitions());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

apisRouter.post('/', async (req, res) => {
  try {
    const a = await apiRegistry.createCustomApi(req.body);
    res.status(201).json(a);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

apisRouter.get('/:id', async (req, res) => {
  try {
    const a = await apiRegistry.getApiDefinition(req.params.id);
    if (!a) return res.status(404).json({ error: 'Not found' });
    res.json(a);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

apisRouter.put('/:id', async (req, res) => {
  try {
    const existing = await apiRegistry.getApiDefinition(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Not found' });
    if (existing.kind === 'custom') {
      const a = await apiRegistry.updateCustomApi(req.params.id, req.body);
      return res.json(a);
    }
    if (existing.kind === 'generated') {
      const a = await apiRegistry.updateGeneratedApi(req.params.id, req.body);
      return res.json(a);
    }
    if (existing.kind === 'orchestration') {
      const o = await orchService.updateOrchestration(req.params.id, req.body);
      if (!o) return res.status(404).json({ error: 'Not found' });
      return res.json(await apiRegistry.getApiDefinition(req.params.id));
    }
    return res.status(400).json({ error: 'Unknown API kind' });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

apisRouter.delete('/:id', async (req, res) => {
  try {
    const existing = await apiRegistry.getApiDefinition(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Not found' });
    if (existing.kind === 'custom') {
      const ok = await apiRegistry.deleteCustomApi(req.params.id);
      if (!ok) return res.status(404).json({ error: 'Not found' });
      return res.status(204).send();
    }
    if (existing.kind === 'generated') {
      const ok = await apiRegistry.deleteGeneratedApi(req.params.id);
      if (!ok) return res.status(404).json({ error: 'Not found' });
      return res.status(204).send();
    }
    if (existing.kind === 'orchestration') {
      const ok = await orchService.deleteOrchestration(req.params.id);
      if (!ok) return res.status(404).json({ error: 'Not found' });
      return res.status(204).send();
    }
    return res.status(400).json({ error: 'Unknown API kind' });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
