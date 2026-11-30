/** Build a media response that supports the byte ranges used by HTML media. */
export function createMediaResponse(
  request: Request,
  buffer: Buffer | Uint8Array,
  contentType: string,
  cacheControl: string,
): Response {
  const bytes = buffer instanceof Buffer ? buffer : Buffer.from(buffer);
  const range = request.headers.get('range');
  const headers = new Headers({
    'Content-Type': contentType || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
  });

  if (!range) {
    headers.set('Content-Length', String(bytes.length));
    return new Response(new Uint8Array(bytes), { status: 200, headers });
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) {
    headers.set('Content-Range', `bytes */${bytes.length}`);
    return new Response(null, { status: 416, headers });
  }

  const requestedStart = match[1] ? Number(match[1]) : null;
  const requestedEnd = match[2] ? Number(match[2]) : null;
  let start = requestedStart ?? Math.max(bytes.length - (requestedEnd ?? 0), 0);
  let end = requestedStart === null
    ? bytes.length - 1
    : requestedEnd ?? bytes.length - 1;

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= bytes.length || start > end) {
    headers.set('Content-Range', `bytes */${bytes.length}`);
    return new Response(null, { status: 416, headers });
  }

  end = Math.min(end, bytes.length - 1);
  const body = new Uint8Array(bytes.subarray(start, end + 1));
  headers.set('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
  headers.set('Content-Length', String(body.byteLength));
  return new Response(body, { status: 206, headers });
}
