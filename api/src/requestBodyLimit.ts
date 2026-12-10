import { bodyLimit } from 'hono/body-limit';

// Big enough for the largest text board document that fits in one 400 KB DynamoDB item.
export const MAX_REQUEST_BODY_BYTES = 512 * 1024;

export const requestBodyLimit = bodyLimit({
  maxSize: MAX_REQUEST_BODY_BYTES,
  onError: (c) => c.json({ error: { code: 'payload_too_large', message: 'Request body is too large' } }, 413),
});
