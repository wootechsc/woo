import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { wahaSessions } from '@/lib/whatsapp/providers/waha-provider';
import { createMediaResponse } from '@/lib/media/range-response';

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Resolve caller account to enforce tenant boundary
  const { data: profile } = await admin()
    .from('profiles')
    .select('account_id')
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .maybeSingle();

  if (!profile?.account_id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { path } = await context.params;
  if (!Array.isArray(path) || path.length === 0) {
    return NextResponse.json({ error: 'Invalid media path' }, { status: 400 });
  }

  // If path includes a session identifier (e.g. account_<id>_...), verify account ownership
  const sessionCandidate = path.length > 1 ? path[0] : null;
  if (sessionCandidate && sessionCandidate.startsWith('account_')) {
    const { data: channel } = await admin()
      .from('whatsapp_channels')
      .select('id')
      .eq('account_id', profile.account_id)
      .eq('phone_number_id', sessionCandidate)
      .maybeSingle();

    if (!channel) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const relativePath = path.map((segment) => encodeURIComponent(segment)).join('/');

  try {
    const downloaded = await wahaSessions.downloadFile(relativePath);
    return createMediaResponse(
      request,
      downloaded.buffer,
      downloaded.contentType || 'application/octet-stream',
      'private, max-age=86400',
    );
  } catch {
    // Fallback: if WAHA cleaned up its ephemeral /tmp file, check if the message
    // metadata in Supabase has an embedded base64 jpegThumbnail.
    // Strictly scoped to the caller's account_id to prevent cross-tenant disclosure.
    const fileName = path[path.length - 1] || '';
    const msgKeyPrefix = fileName.split('.')[0];
    if (msgKeyPrefix) {
      const { data: msg } = await admin()
        .from('messages')
        .select('metadata')
        .eq('account_id', profile.account_id)
        .ilike('message_id', `%${msgKeyPrefix}%`)
        .limit(1)
        .maybeSingle();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const meta = (msg?.metadata as any) || {};
      const innerMsg = meta?.payload?._data?.message || meta?._data?.message || {};
      const thumbB64: string | undefined =
        innerMsg?.imageMessage?.jpegThumbnail ||
        innerMsg?.videoMessage?.jpegThumbnail ||
        meta?.payload?.media?.data;

      if (typeof thumbB64 === 'string' && thumbB64.length > 0) {
        const cleanB64 = thumbB64.replace(/^data:[^;]+;base64,/, '');
        const buf = Buffer.from(cleanB64, 'base64');
        return new NextResponse(new Uint8Array(buf), {
          status: 200,
          headers: {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'private, max-age=86400',
          },
        });
      }
    }

    return NextResponse.json(
      { error: 'Media file no longer available on WooChat API gateway' },
      { status: 404 }
    );
  }
}

