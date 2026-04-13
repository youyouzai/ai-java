/** Resolve {{dot.path}} in strings using context object (steps, body, etc.) */
function getPath(obj, path) {
  const parts = path.split('.').filter(Boolean);
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    const idx = Number(p);
    if (!Number.isNaN(idx) && Array.isArray(cur)) {
      cur = cur[idx];
    } else {
      cur = cur[p];
    }
  }
  return cur;
}

export function resolveValue(value, ctx) {
  if (typeof value === 'string') {
    const m = value.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
    if (m) {
      return getPath(ctx, m[1]);
    }
    return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
      const v = getPath(ctx, path);
      if (v === undefined || v === null) return '';
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
    });
  }
  if (Array.isArray(value)) {
    return value.map((v) => resolveValue(v, ctx));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveValue(v, ctx);
    }
    return out;
  }
  return value;
}
