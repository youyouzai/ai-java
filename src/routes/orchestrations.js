import express from 'express';
import * as orch from '../services/orchestrationService.js';

export const orchestrationsRouter = express.Router();

orchestrationsRouter.get('/', async (req, res) => {
  try {
    res.json(await orch.listOrchestrations());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

orchestrationsRouter.get('/:id', async (req, res) => {
  const o = await orch.getOrchestration(req.params.id);
  if (!o) return res.status(404).json({ error: 'Not found' });
  res.json(o);
});

orchestrationsRouter.post('/', async (req, res) => {
  try {
    const o = await orch.createOrchestration(req.body);
    res.status(201).json(o);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

orchestrationsRouter.put('/:id', async (req, res) => {
  try {
    const o = await orch.updateOrchestration(req.params.id, req.body);
    if (!o) return res.status(404).json({ error: 'Not found' });
    res.json(o);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

orchestrationsRouter.delete('/:id', async (req, res) => {
  const ok = await orch.deleteOrchestration(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Not found' });
  res.status(204).send();
});

orchestrationsRouter.post('/:id/run', async (req, res) => {
  const o = await orch.getOrchestration(req.params.id);
  if (!o) return res.status(404).json({ error: 'Not found' });
  try {
    const out = await orch.executeOrchestration(o, req.body || {});
    res.json({
      ok: true,
      steps: out.steps,
      result: out.result,
      logs: out.logs || []
    });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});
