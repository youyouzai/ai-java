export function api(path, opts = {}) {
  const { headers: hdrIn, body, ...rest } = opts;
  const headers = { ...hdrIn };

  let outBody = body;
  if (outBody != null && typeof outBody === 'object' && !(outBody instanceof FormData) && !(outBody instanceof Blob)) {
    outBody = JSON.stringify(outBody);
  }

  const sendJsonBody =
    outBody !== undefined &&
    outBody !== null &&
    !(outBody instanceof FormData) &&
    !(outBody instanceof Blob);
  if (sendJsonBody && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(path, {
    ...rest,
    headers,
    body: outBody
  }).then(async (r) => {
    const text = await r.text();
    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!r.ok) {
      const msg = data?.error || r.statusText || '请求失败';
      throw new Error(msg);
    }
    return data;
  });
}
