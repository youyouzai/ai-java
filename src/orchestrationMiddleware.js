import { listOrchestrations, executeOrchestration, getOrchestration } from './services/orchestrationService.js';

/**
 * 按库内编排的 outputPath + method 动态执行，无需重启
 */
export async function orchestrationMiddleware(req, res, next) {
  const list = await listOrchestrations();
  const hit = list.find(
    (o) => o.outputPath === req.path && String(o.method).toUpperCase() === req.method.toUpperCase()
  );
  if (!hit) return next();

  const input =
    req.method === 'GET'
      ? { ...req.query, ...(req.body && typeof req.body === 'object' ? req.body : {}) }
      : req.body || {};

  const orch = (await getOrchestration(hit.id)) || hit;

  try {
    const out = await executeOrchestration(orch, input);
    res.json({
      ok: true,
      orchestrationId: hit.id,
      steps: out.steps,
      result: out.result,
      logs: out.logs || []
    });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
}
