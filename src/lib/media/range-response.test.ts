import { describe, expect, it } from 'vitest';
import { createMediaResponse } from './range-response';

const request = (range?: string) => new Request('https://example.test/audio.ogg', {
  headers: range ? { Range: range } : undefined,
});

describe('createMediaResponse', () => {
  it('returns the complete media when no range is requested', async () => {
    const response = createMediaResponse(request(), Buffer.from('abcdef'), 'audio/ogg', 'private');
    expect(response.status).toBe(200);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('content-length')).toBe('6');
    expect(await response.text()).toBe('abcdef');
  });

  it('returns a partial response for media range requests', async () => {
    const response = createMediaResponse(request('bytes=2-4'), Buffer.from('abcdef'), 'audio/ogg', 'private');
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 2-4/6');
    expect(await response.text()).toBe('cde');
  });

  it('supports open-ended and suffix ranges', async () => {
    const bytes = Buffer.from('abcdef');
    expect(await createMediaResponse(request('bytes=3-'), bytes, 'audio/ogg', 'private').text()).toBe('def');
    expect(await createMediaResponse(request('bytes=-2'), bytes, 'audio/ogg', 'private').text()).toBe('ef');
  });

  it('rejects invalid ranges', async () => {
    const response = createMediaResponse(request('bytes=99-100'), Buffer.from('abcdef'), 'audio/ogg', 'private');
    expect(response.status).toBe(416);
    expect(response.headers.get('content-range')).toBe('bytes */6');
  });
});
