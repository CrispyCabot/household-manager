import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { MAX_REQUEST_BODY_BYTES } from './requestBodyLimit.js';

function post(bytes: number) {
  const app = createApp();
  app.post('/__echo', async (c) => c.json({ length: (await c.req.text()).length }));
  return app.request('/__echo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ padding: 'x'.repeat(bytes) }),
  });
}

describe('request body limit', () => {
  it('accepts a body under the limit', async () => {
    expect((await post(MAX_REQUEST_BODY_BYTES - 100)).status).toBe(200);
  });

  it('rejects a larger body with 413', async () => {
    const res = await post(MAX_REQUEST_BODY_BYTES);
    expect(res.status).toBe(413);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'payload_too_large', message: 'Request body is too large' },
    });
  });
});
